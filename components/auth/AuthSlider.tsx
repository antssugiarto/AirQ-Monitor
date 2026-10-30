"use client"

import { useState, useEffect, useRef } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Eye, EyeOff, ArrowLeft, RotateCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { lookupEmailByUsername, sendOtpAction, verifyOtpAction, resetPasswordAction } from '@/app/login/actions'
import { translateError } from '@/lib/utils/errors'
import BrandLoading from '@/components/common/BrandLoading'
import { triggerSegmentTransition } from '@/components/common/GlobalSegmentTransition'

interface AuthSliderProps {
  initialMode: 'login' | 'lupa-password'
  initialStep?: 'otp' | 'password' | 'success'
}

export default function AuthSlider({ initialMode, initialStep = 'otp' }: AuthSliderProps) {
  const router = useRouter()
  const [mode, setMode] = useState<'login' | 'lupa-password'>(initialMode)

  const [loginUsername, setLoginUsername] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [showLoginPassword, setShowLoginPassword] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [loginLoading, setLoginLoading] = useState(false)

  useEffect(() => {
    const sessionMsg = sessionStorage.getItem('airq_login_message')
    if (sessionMsg) {
      setLoginError(sessionMsg)
      sessionStorage.removeItem('airq_login_message')
    }
  }, [])

  useEffect(() => {
    if (loginError) {
      const timer = setTimeout(() => {
        setLoginError(null)
      }, 5000)
      return () => clearTimeout(timer)
    }
  }, [loginError])

  const [lpStep, setLpStep] = useState<'otp' | 'password' | 'success'>(initialStep)
  const [maskedEmail, setMaskedEmail] = useState<string>('')
  const [otpCode, setOtpCode] = useState<string>('')
  const [newPassword, setNewPassword] = useState<string>('')
  const [confirmPassword, setConfirmPassword] = useState<string>('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const [lpLoading, setLpLoading] = useState(false)
  const [lpSubmitting, setLpSubmitting] = useState(false)
  const [lpError, setLpError] = useState<string | null>(null)
  const [lpSuccessInfo, setLpSuccessInfo] = useState<string | null>(null)

  const [cooldown, setCooldown] = useState<number>(0)
  const [expiresIn, setExpiresIn] = useState<number>(0)
  const isExpired = Boolean(maskedEmail && expiresIn === 0)

  const expiryTimestampRef = useRef<number>(0)
  const cooldownTimestampRef = useRef<number>(0)

  const [isCheckingAuth, setIsCheckingAuth] = useState(true)
  const otpTriggeredRef = useRef(false)
  const supabase = createClient()

  useEffect(() => {
    let isMounted = true
    const checkActiveSession = async () => {
      const startTime = Date.now()
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (session) {
          router.replace('/admin')
          return
        }
      } catch (err) {
        console.error('Session check error:', err)
      }

      const elapsed = Date.now() - startTime
      const minDelay = 500
      if (elapsed < minDelay) {
        await new Promise((r) => setTimeout(r, minDelay - elapsed))
      }

      if (isMounted) {
        setIsCheckingAuth(false)
      }
    }

    checkActiveSession()
    return () => {
      isMounted = false
    }
  }, [router, supabase])

  // 1. Bersihkan URL agar murni /login tanpa query parameters (?mode=... / ?step=...)
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  // 2. Pulihkan mode & step dari sessionStorage saat browser direfresh
  useEffect(() => {
    try {
      const savedMode = sessionStorage.getItem('airq_auth_mode') as 'login' | 'lupa-password' | null
      const savedStep = sessionStorage.getItem('airq_auth_step') as 'otp' | 'password' | 'success' | null

      if (savedMode === 'lupa-password') {
        setMode('lupa-password')
        if (savedStep === 'password') {
          setLpStep('password')
        } else {
          setLpStep('otp')
          if (!otpTriggeredRef.current) {
            otpTriggeredRef.current = true
            triggerOtp()
          }
        }
      }
    } catch {}
  }, [])

  // 3. Sinkronisasi state ke sessionStorage (bukan URL) agar saat refresh posisi bertahan
  useEffect(() => {
    try {
      if (mode === 'lupa-password' && lpStep !== 'success') {
        sessionStorage.setItem('airq_auth_mode', 'lupa-password')
        sessionStorage.setItem('airq_auth_step', lpStep)
      } else {
        sessionStorage.removeItem('airq_auth_mode')
        sessionStorage.removeItem('airq_auth_step')
      }
    } catch {}
  }, [mode, lpStep])

  // Timer hitung mundur Cooldown & Kedaluwarsa OTP berbasis timestamp presisi
  useEffect(() => {
    const updateCountdowns = () => {
      const now = Date.now()
      if (expiryTimestampRef.current > 0) {
        const remExp = Math.max(0, Math.ceil((expiryTimestampRef.current - now) / 1000))
        setExpiresIn(remExp)
      }
      if (cooldownTimestampRef.current > 0) {
        const remCool = Math.max(0, Math.ceil((cooldownTimestampRef.current - now) / 1000))
        setCooldown(remCool)
      }
    }

    const timer = setInterval(updateCountdowns, 1000)
    window.addEventListener('focus', updateCountdowns)
    document.addEventListener('visibilitychange', updateCountdowns)

    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', updateCountdowns)
      document.removeEventListener('visibilitychange', updateCountdowns)
    }
  }, [])

  // Format detik ke MM:SS
  const formatSeconds = (sec: number) => {
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }

  // Kirim kode OTP
  const triggerOtp = async () => {
    setLpLoading(true)
    setLpError(null)
    const res = await sendOtpAction()
    setLpLoading(false)

    const now = Date.now()
    if (res.success && res.maskedEmail) {
      setMaskedEmail(res.maskedEmail)
      const cool = res.cooldownSeconds || 60
      const exp = res.expiresInSeconds || 300
      setCooldown(cool)
      setExpiresIn(exp)
      cooldownTimestampRef.current = now + cool * 1000
      expiryTimestampRef.current = now + exp * 1000
      setLpSuccessInfo('Kode verifikasi 6 digit telah dikirimkan ke email Anda.')
    } else {
      setLpError(res.error || 'Gagal mengirimkan kode verifikasi.')
      if (res.cooldownSeconds !== undefined) {
        setCooldown(res.cooldownSeconds)
        cooldownTimestampRef.current = now + res.cooldownSeconds * 1000
      }
      if (res.expiresInSeconds !== undefined && res.expiresInSeconds > 0) {
        setExpiresIn(res.expiresInSeconds)
        expiryTimestampRef.current = now + res.expiresInSeconds * 1000
      }
      if (res.maskedEmail) {
        setMaskedEmail(res.maskedEmail)
      }
    }
  }

  // Jika langsung membuka halaman Lupa Password, kirim OTP otomatis
  // KECUALI jika sudah berada di step 'password', tidak perlu kirim OTP lagi.
  useEffect(() => {
    if (initialMode === 'lupa-password' && initialStep !== 'password' && !otpTriggeredRef.current) {
      otpTriggeredRef.current = true
      triggerOtp()
    }
  }, [initialMode, initialStep])

  // Navigasi geser: Kolom kiri meluncur ke kanan menutupi form login
  const handleGoToLupaPassword = () => {
    setMode('lupa-password')
    setLoginError(null)
    if (!otpTriggeredRef.current) {
      otpTriggeredRef.current = true
      triggerOtp()
    }
  }

  // Navigasi geser kembali: Kolom meluncur kembali ke kiri
  const handleGoToLogin = () => {
    setMode('login')
    setLpError(null)
    setLpStep('otp')
    otpTriggeredRef.current = false
    try {
      sessionStorage.removeItem('airq_auth_mode')
      sessionStorage.removeItem('airq_auth_step')
    } catch {}
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState(null, '', window.location.pathname)
    }
  }

  // Submit Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginLoading(true)
    setLoginError(null)

    let finalEmail = loginUsername
    if (!loginUsername.includes('@')) {
      const resolvedEmail = await lookupEmailByUsername(loginUsername)
      if (resolvedEmail) {
        finalEmail = resolvedEmail
      } else {
        finalEmail = `${loginUsername}@example.com`
      }
    }

    const { error } = await supabase.auth.signInWithPassword({ email: finalEmail, password: loginPassword })

    if (error) {
      console.error('Login error:', error.message)
      setLoginError(translateError(error.message))
      setLoginLoading(false)
    } else {
      const nowStr = Date.now().toString()
      document.cookie = `airq_last_activity=${nowStr}; path=/; SameSite=Lax`
      try { localStorage.setItem('airq_admin_last_activity', nowStr) } catch {}
      triggerSegmentTransition()
      router.push('/admin')
      router.refresh()
    }

  }

  // Kirim Ulang OTP
  const handleResendOtp = async () => {
    if (cooldown > 0 || lpSubmitting) return
    setLpSubmitting(true)
    setLpError(null)
    setLpSuccessInfo(null)

    const res = await sendOtpAction()
    setLpSubmitting(false)

    const now = Date.now()
    if (res.success && res.maskedEmail) {
      setMaskedEmail(res.maskedEmail)
      const cool = res.cooldownSeconds || 60
      const exp = res.expiresInSeconds || 300
      setCooldown(cool)
      setExpiresIn(exp)
      cooldownTimestampRef.current = now + cool * 1000
      expiryTimestampRef.current = now + exp * 1000
      setOtpCode('')
      setLpSuccessInfo('Kode verifikasi baru telah dikirimkan ke email Anda.')
    } else {
      setLpError(res.error || 'Gagal mengirim ulang kode.')
      if (res.cooldownSeconds !== undefined) {
        setCooldown(res.cooldownSeconds)
        cooldownTimestampRef.current = now + res.cooldownSeconds * 1000
      }
      if (res.expiresInSeconds !== undefined && res.expiresInSeconds > 0) {
        setExpiresIn(res.expiresInSeconds)
        expiryTimestampRef.current = now + res.expiresInSeconds * 1000
      }
      if (res.maskedEmail) {
        setMaskedEmail(res.maskedEmail)
      }
    }
  }

  // Verifikasi OTP
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isExpired) {
      setLpError('Kode OTP telah kedaluwarsa. Silakan klik "Kirim Ulang Kode" di bawah.')
      return
    }
    if (otpCode.length !== 6) {
      setLpError('Harap masukkan 6 digit kode OTP.')
      return
    }

    setLpSubmitting(true)
    setLpError(null)
    setLpSuccessInfo(null)

    const res = await verifyOtpAction(otpCode)
    setLpSubmitting(false)

    if (res.success) {
      setLpStep('password')
    } else {
      setLpError(res.error || 'Kode verifikasi tidak sesuai.')
    }
  }

  // Simpan Password Baru
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPassword.length < 8) {
      setLpError('Password baru minimal harus 8 karakter.')
      return
    }
    if (newPassword !== confirmPassword) {
      setLpError('Konfirmasi password tidak cocok dengan password baru.')
      return
    }

    setLpSubmitting(true)
    setLpError(null)

    const res = await resetPasswordAction(newPassword, confirmPassword)
    setLpSubmitting(false)

    if (res.success) {
      setLpStep('success')
      try {
        sessionStorage.removeItem('airq_auth_mode')
        sessionStorage.removeItem('airq_auth_step')
      } catch {}
      if (typeof window !== 'undefined' && window.location.search) {
        window.history.replaceState(null, '', window.location.pathname)
      }
    } else {
      setLpError(res.error || 'Gagal memperbarui password.')
    }
  }

  // Form lupa password
  const renderLupaPasswordForm = () => (
    <div className="w-full max-w-[400px] mx-auto md:mx-0">
      <button
        type="button"
        onClick={handleGoToLogin}
        className="inline-flex items-center gap-2 font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] hover:text-[#2A2A2A] uppercase transition-colors duration-200 mb-8 select-none cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Kembali ke Masuk
      </button>

      {lpStep === 'otp' && (
        <div className="animate-page-enter">
          <div className="mb-4">
            <h1 className="text-[28px] md:text-[34px] font-bold text-[#2A2A2A] leading-tight tracking-tight">
              Verifikasi Kode
            </h1>
            <p className="text-[15px] font-normal text-[#595959] leading-relaxed mt-2">
              {maskedEmail
                ? `Kode OTP telah dikirimkan ke email ${maskedEmail}. Masukkan kode di bawah ini.`
                : 'Masukkan 6 digit kode OTP yang telah dikirimkan ke email administrator.'}
            </p>
            {maskedEmail && (
              <p className="font-mono text-[11px] text-[#8C8C8C] uppercase tracking-wider mt-2">
                Kedaluwarsa:{' '}
                <span className={isExpired ? 'text-red-600 font-bold' : 'text-[#2A2A2A]'}>
                  {isExpired ? 'Kode Hangus' : formatSeconds(expiresIn)}
                </span>
              </p>
            )}
          </div>

          <div className="min-h-[24px] mb-6 flex flex-col justify-end">
            {lpError ? (
              <p className="text-[13px] text-red-600 animate-fade-in">
                {cooldown > 0 && lpError.startsWith('Harap tunggu')
                  ? `Harap tunggu ${cooldown} detik sebelum meminta kode baru.`
                  : lpError}
              </p>
            ) : lpSuccessInfo ? (
              <p className="text-[13px] text-[#595959] animate-fade-in">{lpSuccessInfo}</p>
            ) : null}
          </div>

          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
                  Kode OTP (6 Digit)
                </label>
                <span className="font-mono text-[11px] text-[#8C8C8C]">
                  {otpCode.length}/6
                </span>
              </div>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                placeholder="123456"
                value={otpCode}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, '').slice(0, 6)
                  setOtpCode(val)
                  if (lpError) setLpError(null)
                }}
                required
                autoFocus
                disabled={lpLoading || lpSubmitting || isExpired}
                className="w-full bg-white border border-[#E5E2DC] text-[#2A2A2A] text-[22px] font-mono font-bold tracking-[0.5em] text-center placeholder-[#D1CDC7] px-4 py-3.5 rounded-sm outline-none focus:border-[#2A2A2A] transition-colors duration-200 disabled:opacity-50"
              />
            </div>

            <button
              type="submit"
              disabled={lpLoading || lpSubmitting || otpCode.length !== 6 || isExpired}
              className="w-full bg-[#2A2A2A] text-white text-[14px] font-medium py-3 rounded-sm hover:bg-[#595959] transition-colors duration-200 disabled:opacity-40 mt-1 cursor-pointer disabled:cursor-not-allowed"
            >
              {lpSubmitting ? 'Memverifikasi...' : 'Verifikasi'}
            </button>

            <div className="flex flex-col items-center gap-1.5 pt-2 border-t border-[#E5E2DC]">
              <p className="text-[12px] text-[#8C8C8C]">
                Tidak menerima kode di email?
              </p>
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={cooldown > 0 || lpSubmitting || lpLoading}
                className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#2A2A2A] hover:text-[#595959] uppercase transition-colors disabled:text-[#B8B4AE] disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className={`h-3 w-3 ${lpSubmitting ? 'animate-spin' : ''}`} />
                {cooldown > 0 ? `Kirim ulang (${formatSeconds(cooldown)})` : 'Kirim Ulang Kode'}
              </button>
            </div>
          </form>
        </div>
      )}

      {lpStep === 'password' && (
        <div className="animate-page-enter">
          <div className="mb-4">
            <h1 className="text-[28px] md:text-[34px] font-bold text-[#2A2A2A] leading-tight tracking-tight">
              Password Baru
            </h1>
            <p className="text-[15px] font-normal text-[#595959] leading-relaxed mt-2">
              Kode terverifikasi. Silakan tentukan password baru untuk akun administrator Anda.
            </p>
          </div>

          <div className="min-h-[24px] mb-6 flex flex-col justify-end">
            {lpError && (
              <p className="text-[13px] text-red-600 animate-fade-in">{lpError}</p>
            )}
          </div>

          <form onSubmit={handleResetPassword} className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <label className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
                Password Baru (Min. 8 Karakter)
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  placeholder="Masukkan password baru"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value)
                    if (lpError) setLpError(null)
                  }}
                  required
                  minLength={8}
                  className="w-full bg-white border border-[#E5E2DC] text-[#2A2A2A] text-[14px] placeholder-[#B8B4AE] px-4 py-3 pr-11 rounded-sm outline-none focus:border-[#2A2A2A] transition-colors duration-200"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C8C8C] hover:text-[#2A2A2A] p-1 transition-colors duration-200 cursor-pointer"
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
                Konfirmasi Password Baru
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="Ulangi password baru"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value)
                    if (lpError) setLpError(null)
                  }}
                  required
                  minLength={8}
                  className="w-full bg-white border border-[#E5E2DC] text-[#2A2A2A] text-[14px] placeholder-[#B8B4AE] px-4 py-3 pr-11 rounded-sm outline-none focus:border-[#2A2A2A] transition-colors duration-200"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C8C8C] hover:text-[#2A2A2A] p-1 transition-colors duration-200 cursor-pointer"
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={lpSubmitting}
              className="w-full bg-[#2A2A2A] text-white text-[14px] font-medium py-3 rounded-sm hover:bg-[#595959] transition-colors duration-200 disabled:opacity-40 mt-3 cursor-pointer"
            >
              {lpSubmitting ? 'Menyimpan...' : 'Simpan'}
            </button>
          </form>
        </div>
      )}

      {lpStep === 'success' && (
        <div className="animate-page-enter">
          <div className="mb-4">
            <h1 className="text-[28px] md:text-[34px] font-bold text-[#2A2A2A] leading-tight tracking-tight">
              Password Diperbarui
            </h1>
            <p className="text-[15px] font-normal text-[#595959] leading-relaxed mt-2">
              Password administrator Anda telah berhasil diperbarui. Silakan kembali ke halaman masuk menggunakan kredensial baru Anda.
            </p>
          </div>

          <div className="pt-4">
            <button
              type="button"
              onClick={handleGoToLogin}
              className="w-full bg-[#2A2A2A] text-white text-[14px] font-medium py-3 rounded-sm hover:bg-[#595959] transition-colors duration-200 cursor-pointer"
            >
              Masuk Sekarang
            </button>
          </div>
        </div>
      )}
    </div>
  )

  // Form login
  const renderLoginForm = () => (
    <div className="w-full max-w-[400px] mx-auto md:mx-0">
      <div className="mb-4">
        <h1 className="text-[28px] md:text-[34px] font-bold text-[#2A2A2A] leading-tight tracking-tight">
          Masuk
        </h1>
        <p className="text-[15px] font-normal text-[#595959] leading-relaxed mt-2">
          Kelola sistem pemantauan kualitas udara.
        </p>
      </div>

      <div className="min-h-[24px] mb-6 flex flex-col justify-end">
        {loginError && (
          <p className="text-[13px] text-red-600 animate-fade-in">{loginError}</p>
        )}
      </div>

      <form onSubmit={handleLogin} className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <label className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
            Username
          </label>
          <input
            type="text"
            placeholder="Masukkan username"
            value={loginUsername}
            onChange={(e) => setLoginUsername(e.target.value)}
            required
            className="w-full bg-white border border-[#E5E2DC] text-[#2A2A2A] text-[14px] placeholder-[#B8B4AE] px-4 py-3 rounded-sm outline-none focus:border-[#2A2A2A] transition-colors duration-200"
          />
        </div>

        <div className="flex flex-col gap-2">
          <label className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
            Password
          </label>
          <div className="relative">
            <input
              type={showLoginPassword ? 'text' : 'password'}
              placeholder="Masukkan password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              required
              className="w-full bg-white border border-[#E5E2DC] text-[#2A2A2A] text-[14px] placeholder-[#B8B4AE] px-4 py-3 pr-11 rounded-sm outline-none focus:border-[#2A2A2A] transition-colors duration-200"
            />
            <button
              type="button"
              onClick={() => setShowLoginPassword(!showLoginPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C8C8C] hover:text-[#2A2A2A] p-1 transition-colors duration-200 cursor-pointer"
            >
              {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loginLoading}
          className="w-full bg-[#2A2A2A] text-white text-[14px] font-medium py-3 rounded-sm hover:bg-[#595959] transition-colors duration-200 disabled:opacity-40 mt-4 cursor-pointer"
        >
          {loginLoading ? 'Memverifikasi...' : 'Masuk'}
        </button>

        {/* Tombol Lupa Password memicu pergeseran kolom ke kanan */}
        <div className="text-center mt-1">
          <button
            type="button"
            onClick={handleGoToLupaPassword}
            className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] hover:text-[#2A2A2A] uppercase transition-colors duration-200 cursor-pointer"
          >
            Lupa Password?
          </button>
        </div>
      </form>
    </div>
  )

  // Panel branding visual
  const renderBrandingContent = () => (
    <div className="w-full h-full flex flex-col justify-between relative">
      {/* Dekorasi Teknis (Crosshair / Garis) */}
      <div className="absolute inset-0 pointer-events-none opacity-20 hidden md:block">
        <div className={`transition-opacity duration-500 ${mode === 'login' ? 'opacity-100' : 'opacity-0'}`}>
          <div className="absolute bottom-1/3 right-12 w-12 h-px bg-[#8C8C8C]" />
          <div className="absolute bottom-1/3 right-12 w-px h-12 bg-[#8C8C8C]" />
        </div>
        <div className={`transition-opacity duration-500 ${mode === 'lupa-password' ? 'opacity-100' : 'opacity-0'}`}>
          <div className="absolute bottom-1/3 left-12 w-12 h-px bg-[#8C8C8C]" />
          <div className="absolute bottom-1/3 left-12 w-px h-12 bg-[#8C8C8C]" />
        </div>
      </div>

      <div>
        <Link
          href="/"
          onClick={() => triggerSegmentTransition()}
          className="inline-flex items-center gap-2.5 group cursor-pointer"
          title="Kembali ke Beranda"
        >
          <Image src="/blogo.png" alt="Logo" width={24} height={24} className="object-contain transition-transform group-hover:scale-105" />
          <span className="font-mono text-[11px] md:text-[12px] font-semibold tracking-[0.2em] text-[#2A2A2A] uppercase select-none mt-0.5">
            AirQ Monitor
          </span>
        </Link>
        <div className="h-px w-12 bg-[#E5E2DC] my-6" />

        <div className="relative min-h-[75px] max-w-sm mt-12">
          {/* Dekorasi Sudut Pojok Kiri Atas Tulisan */}
          <div className="absolute -top-3.5 -left-3.5 w-8 h-px bg-[#8C8C8C] opacity-30 pointer-events-none hidden md:block" />
          <div className="absolute -top-3.5 -left-3.5 w-px h-8 bg-[#8C8C8C] opacity-30 pointer-events-none hidden md:block" />

          <p
            className={`text-[14px] md:text-[15px] text-[#595959] leading-relaxed absolute inset-0 transition-opacity duration-500 ${
              mode === 'login' ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            Panel kontrol terpusat untuk mengelola jaringan perangkat sensor IoT dan memantau status operasional secara real-time.
          </p>
          <p
            className={`text-[14px] md:text-[15px] text-[#595959] leading-relaxed absolute inset-0 transition-opacity duration-500 ${
              mode === 'lupa-password' ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            Protokol pemulihan kredensial terverifikasi. Pastikan keamanan kode verifikasi dan jangan membagikannya kepada siapa pun.
          </p>
        </div>
      </div>

      <div className="mt-auto">
        <div className="relative min-h-[38px]">
          <div
            className={`transition-opacity duration-500 absolute inset-0 ${
              mode === 'login' ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <p className="font-mono text-[10px] tracking-[0.2em] text-[#8C8C8C] uppercase mb-1">Mode</p>
            <p className="font-mono text-[11px] tracking-[0.1em] text-[#2A2A2A] uppercase">Admin Access</p>
          </div>
          <div
            className={`transition-opacity duration-500 absolute inset-0 ${
              mode === 'lupa-password' ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <p className="font-mono text-[10px] tracking-[0.2em] text-[#8C8C8C] uppercase mb-1">Protokol</p>
            <p className="font-mono text-[11px] tracking-[0.1em] text-[#2A2A2A] uppercase">Credential Recovery</p>
          </div>
        </div>

        <div className="pt-16">
          <p className="font-mono text-[11px] text-[#8C8C8C] tracking-widest uppercase">
            &copy; {new Date().getFullYear()} AirQ Monitor
          </p>
        </div>
      </div>
    </div>
  )

  if (isCheckingAuth) {
    return <BrandLoading fullScreen={true} />
  }

  return (
    <div className="min-h-screen bg-[#F7F5F2] font-sans w-full relative overflow-hidden">

      {/* Tampilan Mobile: Layout Vertikal */}
      <div className="block md:hidden min-h-screen flex flex-col p-8">
        <div className="mb-8 animate-fade-in">
          <Link
            href="/"
            onClick={() => triggerSegmentTransition()}
            className="inline-flex items-center gap-2.5 group cursor-pointer"
            title="Kembali ke Beranda"
          >
            <Image src="/blogo.png" alt="Logo" width={24} height={24} className="object-contain transition-transform group-hover:scale-105" />
            <span className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#2A2A2A] uppercase">
              AirQ Monitor
            </span>
          </Link>
          <div className="h-px w-12 bg-[#E5E2DC] my-4" />
        </div>

        <div className="flex-1 flex flex-col justify-center animate-page-enter delay-75">
          {mode === 'login' ? renderLoginForm() : renderLupaPasswordForm()}
        </div>

        <div className="pt-8 animate-fade-in delay-150">
          <p className="font-mono text-[10px] text-[#8C8C8C] tracking-widest uppercase">
            &copy; {new Date().getFullYear()} AirQ Monitor
          </p>
        </div>
      </div>

      {/* Tampilan Desktop: Sliding overlay panel */}
      <div className="hidden md:flex min-h-screen w-full relative">

        {/* Form area */}
        {/* Sisi Kiri (0% - 50%): Form Lupa Password */}
        <div
          className={`w-1/2 min-h-screen flex flex-col justify-center p-8 md:p-12 lg:p-20 relative transition-opacity duration-300 ${
            mode === 'lupa-password' ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="animate-page-enter delay-75">
            {renderLupaPasswordForm()}
          </div>
        </div>

        {/* Garis Pembatas Vertikal di Tengah Layar (50%) */}
        <div className="absolute top-0 bottom-0 left-1/2 w-px bg-[#E5E2DC] z-10 pointer-events-none animate-fade-in delay-150" />

        {/* Sisi Kanan (50% - 100%): Form Login */}
        <div
          className={`w-1/2 min-h-screen flex flex-col justify-center p-8 md:p-12 lg:p-20 relative transition-opacity duration-300 ${
            mode === 'login' ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="animate-page-enter delay-75">
            {renderLoginForm()}
          </div>
        </div>

        {/* Overlay branding geser */}
        {/*
          Saat mode === 'login'        -> translate-x-0 (berada di kiri)
          Saat mode === 'lupa-password' -> translate-x-full (meluncur ke kanan)
        */}
        <div
          className={`absolute top-0 bottom-0 left-0 w-1/2 bg-[#F7F5F2] z-30 p-8 md:p-12 lg:p-20 border-r border-l border-[#E5E2DC] shadow-[-1px_0_0_0_#E5E2DC] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] animate-fade-in ${
            mode === 'login' ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          {renderBrandingContent()}
        </div>

      </div>

    </div>
  )
}
