'use server'

import { cookies } from 'next/headers'
import crypto from 'crypto'
import { createClient } from '@supabase/supabase-js'

const SECRET = process.env.SUPABASE_SERVICE_ROLE_KEY || 'airq-secret-key-fallback'
const OTP_EXPIRY_MS = 5 * 60 * 1000 // 5 menit

// Helper utilities autentikasi & OTP

function calculateCooldownSeconds(resendCount: number): number {
  const base = 60
  if (resendCount <= 1) return base
  if (resendCount === 2) return Math.round(base * 1.25)
  if (resendCount === 3) return Math.round(base * 1.5)
  if (resendCount === 4) return base * 2
  return base * 4
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@')
  if (!domain) return email
  if (local.length <= 4) return `${local.slice(0, 1)}***@${domain}`
  return `${local.slice(0, 3)}***${local.slice(-4)}@${domain}`
}

function signData(data: object): string {
  const json = JSON.stringify(data)
  const hmac = crypto.createHmac('sha256', SECRET).update(json).digest('hex')
  return Buffer.from(json).toString('base64url') + '.' + hmac
}

function verifySignedData<T>(token: string): T | null {
  try {
    const [payloadB64, signature] = token.split('.')
    if (!payloadB64 || !signature) return null
    const json = Buffer.from(payloadB64, 'base64url').toString('utf8')
    const expectedHmac = crypto.createHmac('sha256', SECRET).update(json).digest('hex')
    if (crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedHmac))) {
      return JSON.parse(json) as T
    }
  } catch {
    return null
  }
  return null
}

interface ResetSessionPayload {
  userId?: string
  email: string
  expiresAt: number
  lastSentAt: number
  resendCount: number
}

function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Konfigurasi server database tidak lengkap.')
  return createClient(url, key)
}

// Server Actions autentikasi

export async function lookupEmailByUsername(username: string): Promise<string | null> {
  try {
    const supabase = createAdminClient()
    const { data, error } = await supabase
      .from('users')
      .select('id')
      .eq('username', username)
      .single()

    if (error || !data) return null

    const { data: authData, error: authError } = await supabase.auth.admin.getUserById(data.id)
    if (authError || !authData.user) return null

    return authData.user.email ?? null
  } catch {
    return null
  }
}

export async function sendOtpAction(): Promise<{
  success: boolean
  maskedEmail?: string
  cooldownSeconds?: number
  expiresInSeconds?: number
  error?: string
}> {
  try {
    const cookieStore = await cookies()
    const existingCooldownCookie = cookieStore.get('airq_otp_cooldown')?.value
    const existingSessionCookie = cookieStore.get('airq_reset_session')?.value
    const previousSession = existingCooldownCookie
      ? verifySignedData<ResetSessionPayload>(existingCooldownCookie)
      : (existingSessionCookie ? verifySignedData<ResetSessionPayload>(existingSessionCookie) : null)

    const supabase = createAdminClient()
    const { data: dbUser, error: userError } = await supabase
      .from('users')
      .select('id, email, username')
      .order('created_at', { ascending: true })
      .limit(1)
      .single()

    if (userError || !dbUser?.email) {
      return { success: false, error: 'Akun administrator tidak ditemukan di sistem.' }
    }

    let resendCount = 1
    if (previousSession?.lastSentAt) {
      const allowedCooldown = calculateCooldownSeconds(previousSession.resendCount || 1)
      const elapsed = Math.floor((Date.now() - previousSession.lastSentAt) / 1000)

      if (elapsed > 15 * 60) {
        resendCount = 1
      } else if (elapsed < allowedCooldown) {
        const remainingCooldown = allowedCooldown - elapsed
        const remainingExpiry = Math.max(0, Math.floor((previousSession.expiresAt - Date.now()) / 1000))
        return {
          success: false,
          error: `Harap tunggu ${remainingCooldown} detik sebelum meminta kode baru.`,
          cooldownSeconds: remainingCooldown,
          expiresInSeconds: remainingExpiry > 0 ? remainingExpiry : Math.floor(OTP_EXPIRY_MS / 1000),
          maskedEmail: maskEmail(previousSession.email || dbUser.email),
        }
      } else {
        resendCount = (previousSession.resendCount || 1) + 1
      }
    }

    const now = Date.now()
    const expiresAt = now + OTP_EXPIRY_MS

    // Panggil Supabase untuk mengirimkan email Reset Password dengan {{ .Token }}
    const clientSupabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    )
    const { error: resetError } = await clientSupabase.auth.resetPasswordForEmail(dbUser.email)

    if (resetError) {
      console.error('[sendOtpAction resetPasswordForEmail]', resetError)

      // Deteksi jika Supabase memberlakukan rate limit atau jeda keamanan
      const isRateLimited =
        resetError.status === 429 ||
        resetError.code === 'over_email_send_rate_limit' ||
        resetError.message?.toLowerCase().includes('rate limit') ||
        resetError.message?.toLowerCase().includes('security') ||
        resetError.message?.toLowerCase().includes('seconds') ||
        resetError.message?.toLowerCase().includes('wait')

      if (isRateLimited) {
        const match = resetError.message?.match(/(\d+)\s*seconds?/i)
        const secondsToWait = match ? parseInt(match[1], 10) : 60

        const cooldownPayload = {
          lastSentAt: Date.now() - Math.max(0, (60 - secondsToWait) * 1000),
          resendCount: resendCount || 1,
          email: dbUser.email,
          expiresAt: Date.now() + OTP_EXPIRY_MS,
        }
        cookieStore.set('airq_otp_cooldown', signData(cooldownPayload), {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
          maxAge: 60 * 30,
        })

        return {
          success: false,
          error: `Harap tunggu ${secondsToWait} detik sebelum meminta kode baru.`,
          cooldownSeconds: secondsToWait,
          expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
          maskedEmail: maskEmail(dbUser.email),
        }
      }

      return { success: false, error: 'Gagal mengirimkan email verifikasi. Coba beberapa saat lagi.' }
    }

    const sessionPayload = {
      userId: dbUser.id,
      email: dbUser.email,
      expiresAt,
      lastSentAt: now,
      resendCount,
    }

    cookieStore.set('airq_reset_session', signData(sessionPayload), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 30,
    })

    cookieStore.set('airq_otp_cooldown', signData(sessionPayload), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 30,
    })

    return {
      success: true,
      maskedEmail: maskEmail(dbUser.email),
      cooldownSeconds: calculateCooldownSeconds(resendCount),
      expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
    }
  } catch (err: unknown) {
    console.error('[sendOtpAction]', err)
    return { success: false, error: 'Gagal mengirimkan kode OTP. Silakan coba lagi.' }
  }
}

export async function verifyOtpAction(inputCode: string): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const cleanCode = inputCode.trim()
    if (!cleanCode || cleanCode.length !== 6) {
      return { success: false, error: 'Masukkan 6 digit kode verifikasi dengan lengkap.' }
    }

    const cookieStore = await cookies()
    const sessionCookie = cookieStore.get('airq_reset_session')?.value
    if (!sessionCookie) {
      return { success: false, error: 'Sesi verifikasi tidak ditemukan. Silakan minta kode baru.' }
    }

    const session = verifySignedData<{
      userId: string; email: string; expiresAt: number
    }>(sessionCookie)

    if (!session) {
      return { success: false, error: 'Sesi verifikasi tidak sah. Silakan minta kode baru.' }
    }

    if (Date.now() > session.expiresAt) {
      return { success: false, error: 'Kode OTP telah kedaluwarsa. Silakan kirim ulang kode baru.' }
    }

    const clientSupabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    )
    const { error: verifyError } = await clientSupabase.auth.verifyOtp({
      email: session.email,
      token: cleanCode,
      type: 'recovery',
    })

    if (verifyError) {
      console.error('[verifyOtpAction verifyOtp]', verifyError)
      return { success: false, error: 'Kode verifikasi tidak sesuai atau telah kedaluwarsa.' }
    }

    const verifiedPayload = {
      userId: session.userId,
      email: session.email,
      expiresAt: Date.now() + 10 * 60 * 1000,
    }

    cookieStore.set('airq_verified_token', signData(verifiedPayload), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 10,
    })

    cookieStore.delete('airq_reset_session')

    return { success: true }
  } catch (err: unknown) {
    console.error('[verifyOtpAction]', err)
    return { success: false, error: 'Terjadi kesalahan saat memverifikasi kode.' }
  }
}

export async function resetPasswordAction(
  newPassword: string,
  confirmPassword: string
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!newPassword || newPassword.length < 8) {
      return { success: false, error: 'Password baru minimal harus 8 karakter.' }
    }

    if (newPassword !== confirmPassword) {
      return { success: false, error: 'Konfirmasi password tidak cocok.' }
    }

    const cookieStore = await cookies()
    const verifiedCookie = cookieStore.get('airq_verified_token')?.value
    if (!verifiedCookie) {
      return { success: false, error: 'Izin pengaturan ulang password telah kedaluwarsa. Silakan ulangi proses.' }
    }

    const verifiedSession = verifySignedData<{
      userId: string; email: string; expiresAt: number
    }>(verifiedCookie)

    if (!verifiedSession || Date.now() > verifiedSession.expiresAt) {
      return { success: false, error: 'Izin pengaturan ulang password sudah tidak berlaku. Silakan ulangi proses.' }
    }

    const supabase = createAdminClient()
    const { error: updateError } = await supabase.auth.admin.updateUserById(
      verifiedSession.userId,
      { password: newPassword }
    )

    if (updateError) {
      console.error('[resetPasswordAction]', updateError)
      return { success: false, error: 'Gagal memperbarui password. Pastikan format password sesuai ketentuan.' }
    }

    cookieStore.delete('airq_verified_token')

    return { success: true }
  } catch (err: unknown) {
    console.error('[resetPasswordAction]', err)
    return { success: false, error: 'Gagal memperbarui password. Silakan coba lagi.' }
  }
}
