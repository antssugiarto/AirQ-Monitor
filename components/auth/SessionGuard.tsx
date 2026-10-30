'use client'

import { useEffect, useRef } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

// Waktu tidak aktif maksimal sebelum otomatis logout (dalam milidetik)
// Default: 15 menit
const IDLE_TIMEOUT_MS = 15 * 60 * 1000 
const ACTIVITY_KEY = 'airq_admin_last_activity'

export default function SessionGuard() {
  const router = useRouter()
  const pathname = usePathname()
  const supabase = createClient()
  const isLoggingOut = useRef(false)

  useEffect(() => {
    // Hanya jalankan di rute admin
    if (!pathname?.startsWith('/admin')) return

    const checkIdleStatus = async () => {
      if (isLoggingOut.current) return

      const lastActivity = localStorage.getItem(ACTIVITY_KEY)
      const now = Date.now()

      // Jika ada data aktivitas terakhir dan sudah melewati batas waktu
      if (lastActivity && (now - parseInt(lastActivity, 10)) > IDLE_TIMEOUT_MS) {
        isLoggingOut.current = true
        localStorage.removeItem(ACTIVITY_KEY)
        document.cookie = 'airq_last_activity=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'
        
        // Simpan pesan di sessionStorage agar URL tetap bersih
        sessionStorage.setItem('airq_login_message', 'Sesi Anda telah berakhir karena tidak ada aktivitas.')

        // Lakukan proses logout
        await supabase.auth.signOut()
        router.push('/login')
      }
    }

    const updateActivity = () => {
      if (isLoggingOut.current) return
      const nowStr = Date.now().toString()
      localStorage.setItem(ACTIVITY_KEY, nowStr)
      document.cookie = `airq_last_activity=${nowStr}; path=/; SameSite=Lax`
    }


    // Cek status saat pertama kali render (misal: user baru buka tab setelah ditinggal lama)
    checkIdleStatus()
    // Perbarui aktivitas saat halaman pertama dimuat
    updateActivity()

    // Daftar event yang dianggap sebagai aktivitas user
    const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart']
    
    // Throttle pembaruan localStorage (agar tidak dieksekusi terus-menerus setiap milidetik)
    let throttleTimer: NodeJS.Timeout | null = null
    const handleActivity = () => {
      if (throttleTimer) return
      throttleTimer = setTimeout(() => {
        updateActivity()
        throttleTimer = null
      }, 2000) // update maksimal setiap 2 detik
    }

    events.forEach(e => window.addEventListener(e, handleActivity))

    // Set interval untuk mengecek apakah waktu idle sudah tercapai
    const intervalId = setInterval(checkIdleStatus, 10000) // Cek setiap 10 detik

    return () => {
      events.forEach(e => window.removeEventListener(e, handleActivity))
      clearInterval(intervalId)
      if (throttleTimer) clearTimeout(throttleTimer)
    }
  }, [pathname, router, supabase.auth])

  return null
}
