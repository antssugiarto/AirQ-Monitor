"use client"

import { useState, useEffect, useCallback } from "react"
import { createClient } from "@/lib/supabase/client"
import { Eye, EyeOff, Loader2 } from "lucide-react"
import { useRouter, useSearchParams } from "next/navigation"
import { translateError } from "@/lib/utils/errors"

// Gaya input form
const INPUT_CLS = 'w-full h-9 px-3 border text-[13px] text-[#2A2A2A] bg-white placeholder:text-[#8C8C8C] focus:outline-none transition-colors duration-200'
const INPUT_DEFAULT  = 'border-[#E5E2DC] focus:border-[#2A2A2A]'
const INPUT_ERROR    = 'border-red-500 focus:border-red-500'
const INPUT_DISABLED = 'border-[#E5E2DC] bg-[#F0EDE8] text-[#8C8C8C] cursor-not-allowed'

function FieldLabel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <label className={`font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase leading-[16px] block ${className}`}>
      {children}
    </label>
  )
}

function Field({ label, id, type = "text", value, onChange, placeholder, hint, disabled = false, error, right, labelClassName }: {
  label: React.ReactNode; id: string; type?: string; value: string
  onChange: (v: string) => void; placeholder?: string; hint?: string
  disabled?: boolean; error?: string; right?: React.ReactNode
  labelClassName?: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <FieldLabel className={labelClassName}>{label}</FieldLabel>
      <div className="relative">
        <input
          id={id} type={type} value={value} placeholder={placeholder} disabled={disabled}
          onChange={e => onChange(e.target.value)}
          className={`${INPUT_CLS} ${right ? 'pr-10' : ''} ${
            error    ? INPUT_ERROR :
            disabled ? INPUT_DISABLED :
                       INPUT_DEFAULT
          }`}
        />
        {right && <div className="absolute right-3 top-1/2 -translate-y-1/2">{right}</div>}
      </div>
      {error && <p className="text-[12px] text-red-500">{error}</p>}
      {hint && !error && <p className="text-[12px] text-[#8C8C8C]">{hint}</p>}
    </div>
  )
}

function StatusAlert({ type, message }: { type: "success" | "error"; message: string }) {
  if (!message) return null
  return (
    <div className="py-0.5">
      <p className={`text-[13px] ${type === 'success' ? 'text-emerald-700' : 'text-red-600'}`}>{message}</p>
    </div>
  )
}

function SaveButton({ onClick, loading }: { onClick: () => void; loading: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="h-9 w-[100px] bg-[#2A2A2A] text-white text-[13px] font-medium hover:bg-[#595959] transition-colors duration-200 disabled:opacity-50 flex items-center justify-center"
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin text-white" /> : "Simpan"}
    </button>
  )
}

function FormSection({ label, description, children }: { label: string; description: string; children: React.ReactNode }) {
  return (
    <div className="py-7 border-b border-[#E5E2DC] last:border-b-0">
      <div className="flex flex-col sm:flex-row items-start gap-6">
        <div className="w-full sm:w-44 shrink-0">
          <p className="text-[13px] font-semibold text-[#2A2A2A]">{label}</p>
          <p className="text-[12px] text-[#8C8C8C] mt-1 leading-relaxed">{description}</p>
        </div>
        <div className="w-full sm:flex-1 min-w-0 space-y-4">{children}</div>
      </div>
    </div>
  )
}

// Komponen utama halaman profil
export default function ProfileClient() {
  const supabase = createClient()
  const router = useRouter()

  const [userId, setUserId]             = useState("")
  const [currentEmail, setCurrentEmail] = useState("")
  const [loading, setLoading]           = useState(true)

  const [fullName, setFullName]       = useState("")
  const [username, setUsername]       = useState("")
  const [infoStatus, setInfoStatus]   = useState<{ type: "success" | "error"; msg: string } | null>(null)
  const [infoLoading, setInfoLoading] = useState(false)
  const [infoErrors, setInfoErrors]   = useState<{ fullName?: string; username?: string }>({})

  const [newEmail, setNewEmail]         = useState("")
  const [emailStatus, setEmailStatus]   = useState<{ type: "success" | "error"; msg: string } | null>(null)
  const [emailLoading, setEmailLoading] = useState(false)
  const [emailError, setEmailError]     = useState("")

  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword]         = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showCurrent, setShowCurrent]         = useState(false)
  const [showNew, setShowNew]                 = useState(false)
  const [showConfirm, setShowConfirm]         = useState(false)
  const [passStatus, setPassStatus]           = useState<{ type: "success" | "error"; msg: string } | null>(null)
  const [passLoading, setPassLoading]         = useState(false)
  const [passErrors, setPassErrors]           = useState<{ current?: string; newPass?: string; confirm?: string }>({})

  const [telegramChatId, setTelegramChatId]     = useState("")
  const [telegramStatus, setTelegramStatus]     = useState<{ type: "success" | "error"; msg: string } | null>(null)
  const [telegramLoading, setTelegramLoading]   = useState(false)

  const searchParams = useSearchParams()

  const load = useCallback(async (showUpdatedMsg = false) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    setUserId(user.id)
    const { data: dbUser } = await supabase
      .from('users')
      .select('full_name, username, email, telegram_chat_id')
      .eq('id', user.id)
      .single()

    const freshEmail = dbUser?.email || user.email || ""
    if (freshEmail) {
      setCurrentEmail(prev => {
        if (showUpdatedMsg && prev && prev !== freshEmail) {
          setEmailStatus({ type: "success", msg: "Email berhasil disinkronkan." })
        }
        return freshEmail
      })
    }
    setFullName(dbUser?.full_name || "")
    setUsername(dbUser?.username || "")
    setTelegramChatId(dbUser?.telegram_chat_id || "")
    setLoading(false)
  }, [supabase])

  useEffect(() => {
    load()

    if (searchParams?.get('success') === 'email_updated') {
      setEmailStatus({ type: "success", msg: "Email berhasil diperbaharui." })
      // Siarkan ke tab lama agar otomatis tersinkronkan tanpa refresh manual
      localStorage.setItem('airq_email_updated', Date.now().toString())
      // Bersihkan parameter url tanpa merefresh halaman
      window.history.replaceState(null, '', '/admin/profil')
    }
  }, [load, searchParams])

  // Sinkronisasi otomatis lintas tab & saat kembali ke tab ini
  useEffect(() => {
    // 1. Tangkap perubahan dari tab lain via storage event
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'airq_email_updated') {
        load(true)
      }
    }
    window.addEventListener('storage', handleStorage)

    // 2. Tangkap saat admin beralih kembali ke tab ini (focus / visibility)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        load(false)
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleVisibility)

    // 3. Tangkap perubahan state autentikasi Supabase
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      load(false)
    })

    return () => {
      window.removeEventListener('storage', handleStorage)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleVisibility)
      subscription.unsubscribe()
    }
  }, [load, supabase])

  // Menghilangkan notifikasi secara otomatis setelah 5 detik
  useEffect(() => {
    if (infoStatus) {
      const timer = setTimeout(() => setInfoStatus(null), 5000)
      return () => clearTimeout(timer)
    }
  }, [infoStatus])

  useEffect(() => {
    if (emailStatus) {
      const timer = setTimeout(() => setEmailStatus(null), 5000)
      return () => clearTimeout(timer)
    }
  }, [emailStatus])

  useEffect(() => {
    if (passStatus) {
      const timer = setTimeout(() => setPassStatus(null), 5000)
      return () => clearTimeout(timer)
    }
  }, [passStatus])

  useEffect(() => {
    if (telegramStatus) {
      const timer = setTimeout(() => setTelegramStatus(null), 5000)
      return () => clearTimeout(timer)
    }
  }, [telegramStatus])

  const handleSaveInfo = async () => {
    const errors: typeof infoErrors = {}
    if (!fullName.trim()) errors.fullName = "Nama lengkap tidak boleh kosong."
    if (!username.trim()) errors.username = "Username tidak boleh kosong."
    else if (username.includes(" ")) errors.username = "Username tidak boleh mengandung spasi."
    if (Object.keys(errors).length > 0) { setInfoErrors(errors); return }
    setInfoErrors({}); setInfoLoading(true); setInfoStatus(null)
    const { error } = await supabase.from('users')
      .update({ full_name: fullName.trim(), username: username.trim() })
      .eq('id', userId)
    setInfoLoading(false)
    if (error) {
      setInfoStatus({ type: "error", msg: translateError(error.message) })
    } else {
      setInfoStatus({ type: "success", msg: "Profil berhasil diperbarui." })
      router.refresh()
    }
  }

  const handleSaveEmail = async () => {
    setEmailError("")
    if (!newEmail.trim()) { setEmailError("Email tidak boleh kosong."); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) { setEmailError("Format email tidak valid."); return }
    if (newEmail === currentEmail) { setEmailError("Email baru sama dengan email saat ini."); return }
    setEmailLoading(true); setEmailStatus(null)
    const { data, error } = await supabase.auth.updateUser(
      { email: newEmail },
      { emailRedirectTo: `${window.location.origin}/auth/callback?next=/admin/profil` }
    )
    setEmailLoading(false)
    if (error) {
      setEmailStatus({ type: "error", msg: translateError(error.message) })
    } else {
      // Jika Supabase mengembalikan new_email, berarti butuh verifikasi. Jika tidak, artinya langsung terganti.
      if (data.user?.new_email) {
        setEmailStatus({ type: "success", msg: `Tautan verifikasi dikirim ke ${newEmail}. Periksa kotak masuk email Anda.` })
      } else {
        setEmailStatus({ type: "success", msg: "Email berhasil diperbarui." })
        // Sinkronisasikan ke tabel users secara manual karena langsung terganti
        await supabase.from('users').update({ email: newEmail }).eq('id', userId)
        router.refresh()
      }
      setNewEmail("")
    }
  }

  const handleSavePassword = async () => {
    const errors: typeof passErrors = {}
    if (!currentPassword) errors.current = "Wajib diisi."
    if (!newPassword) errors.newPass = "Wajib diisi."
    else if (newPassword.length < 8) errors.newPass = "Minimal 8 karakter."
    if (!confirmPassword) errors.confirm = "Wajib diisi."
    else if (newPassword !== confirmPassword) errors.confirm = "Tidak cocok dengan password baru."
    if (Object.keys(errors).length > 0) { setPassErrors(errors); return }
    setPassErrors({}); setPassLoading(true); setPassStatus(null)
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: currentEmail, password: currentPassword })
    if (signInError) { setPassErrors({ current: "Password lama tidak sesuai." }); setPassLoading(false); return }
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    setPassLoading(false)
    if (error) {
      setPassStatus({ type: "error", msg: translateError(error.message) })
    } else {
      setPassStatus({ type: "success", msg: "Password berhasil diperbarui." })
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("")
    }
  }

  const handleSaveTelegram = async () => {
    setTelegramLoading(true); setTelegramStatus(null)
    const { error } = await supabase.from('users')
      .update({ telegram_chat_id: telegramChatId.trim() || null })
      .eq('id', userId)
    setTelegramLoading(false)
    if (error) {
      setTelegramStatus({ type: "error", msg: "Gagal menyimpan Telegram ID." })
    } else {
      setTelegramStatus({ type: "success", msg: "Telegram ID berhasil disimpan." })
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-5 w-5 animate-spin text-[#8C8C8C]" />
      </div>
    )
  }

  const initial = (fullName || username || '?')[0].toUpperCase()

  return (
    <div className="animate-page-enter">
      {/* Page Header */}
      <div className="pb-6 md:pb-8 border-b border-[#E5E2DC] mb-8">
        <p className="font-mono text-[11px] md:text-[12px] font-medium tracking-[0.2em] text-[#8C8C8C] uppercase mb-2">
          Akun
        </p>
        <h1 className="text-[26px] md:text-[32px] font-bold text-[#2A2A2A] leading-tight tracking-tight">
          Profil
        </h1>
        <p className="text-[14px] md:text-[15px] font-normal text-[#595959] leading-relaxed mt-2">
          Kelola informasi akun dan keamanan Anda.
        </p>
      </div>

      {/* User identity strip */}
      <div className="flex items-center gap-4 py-5 border-b border-[#E5E2DC] mb-2">
        <div className="h-10 w-10 border border-[#DCD9D4] bg-[#E7E5E1] flex items-center justify-center shrink-0">
          <span className="font-mono text-[14px] font-semibold text-[#2A2A2A]">{initial}</span>
        </div>
        <div>
          <p className="text-[14px] font-semibold text-[#2A2A2A]">{fullName || "—"}</p>
          <p className="font-mono text-[11px] text-[#8C8C8C] mt-0.5">{username || "—"} · {currentEmail}</p>
        </div>
      </div>

      {/* Form sections */}
      <div>

        {/* Informasi Akun */}
        <FormSection label="Informasi Akun" description="Nama lengkap dan username untuk login.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Nama Lengkap" id="fullName" value={fullName}
              onChange={v => { setFullName(v); if (infoErrors.fullName) setInfoErrors(p => ({ ...p, fullName: undefined })) }}
              placeholder="Nama Lengkap" error={infoErrors.fullName} />
            <Field label="Username" id="username" value={username}
              onChange={v => { setUsername(v); if (infoErrors.username) setInfoErrors(p => ({ ...p, username: undefined })) }}
              placeholder="Username" hint="Tidak boleh mengandung spasi." error={infoErrors.username} />
          </div>
          {infoStatus && <StatusAlert type={infoStatus.type} message={infoStatus.msg} />}
          <div className="flex justify-end"><SaveButton onClick={handleSaveInfo} loading={infoLoading} /></div>
        </FormSection>

        {/* Email */}
        <FormSection label="Email" description="Email untuk notifikasi sistem.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Email Saat Ini" id="currentEmail" value={currentEmail} onChange={() => {}} disabled />
            <Field label="Email Baru" id="newEmail" type="email" value={newEmail}
              onChange={v => { setNewEmail(v); if (emailError) setEmailError("") }}
              placeholder="Email Baru" error={emailError} />
          </div>
          <p className="text-[12px] text-[#8C8C8C]">
            Tautan verifikasi akan dikirim ke email baru. Email lama tetap aktif hingga verifikasi selesai.
          </p>
          {emailStatus && <StatusAlert type={emailStatus.type} message={emailStatus.msg} />}
          <div className="flex justify-end"><SaveButton onClick={handleSaveEmail} loading={emailLoading} /></div>
        </FormSection>

        {/* Telegram ID */}
        <FormSection label="Telegram ID" description="Telegram ID untuk menerima notifikasi perangkat via Telegram Bot.">
          <Field
            label="Telegram ID"
            id="telegramChatId"
            value={telegramChatId}
            onChange={setTelegramChatId}
            placeholder="Telegram ID"
            hint="Kirim pesan ke @userinfobot di Telegram untuk mendapatkan Telegram ID Anda."
          />
          {telegramStatus && <StatusAlert type={telegramStatus.type} message={telegramStatus.msg} />}
          <div className="flex justify-end"><SaveButton onClick={handleSaveTelegram} loading={telegramLoading} /></div>
        </FormSection>

        {/* Password */}
        <FormSection label="Password" description="Gunakan password yang kuat dan tidak mudah ditebak.">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field
              label="Password Lama"
              labelClassName="sm:min-h-[32px]"
              id="currentPassword"
              type={showCurrent ? "text" : "password"}
              value={currentPassword}
              onChange={v => { setCurrentPassword(v); if (passErrors.current) setPassErrors(p => ({ ...p, current: undefined })) }}
              placeholder="Password Lama"
              error={passErrors.current}
              right={<button type="button" onClick={() => setShowCurrent(s => !s)} className="text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors">
                {showCurrent ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>}
            />
            <Field
              label="Password Baru"
              labelClassName="sm:min-h-[32px]"
              id="newPassword"
              type={showNew ? "text" : "password"}
              value={newPassword}
              onChange={v => { setNewPassword(v); if (passErrors.newPass) setPassErrors(p => ({ ...p, newPass: undefined })) }}
              placeholder="Password Baru"
              hint={!passErrors.newPass ? "Minimal 8 karakter." : undefined}
              error={passErrors.newPass}
              right={<button type="button" onClick={() => setShowNew(s => !s)} className="text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors">
                {showNew ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>}
            />
            <Field
              label="Konfirmasi Password"
              labelClassName="sm:min-h-[32px]"
              id="confirmPassword"
              type={showConfirm ? "text" : "password"}
              value={confirmPassword}
              onChange={v => { setConfirmPassword(v); if (passErrors.confirm) setPassErrors(p => ({ ...p, confirm: undefined })) }}
              placeholder="Konfirmasi Password"
              error={passErrors.confirm}
              right={<button type="button" onClick={() => setShowConfirm(s => !s)} className="text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors">
                {showConfirm ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>}
            />
          </div>
          {passStatus && <StatusAlert type={passStatus.type} message={passStatus.msg} />}
          <div className="flex justify-end"><SaveButton onClick={handleSavePassword} loading={passLoading} /></div>
        </FormSection>

      </div>
    </div>
  )
}
