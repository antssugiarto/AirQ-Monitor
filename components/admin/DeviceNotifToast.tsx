"use client"

import { useState, useEffect, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { DeviceStatus, NotificationLog } from '@/types'
import { X } from 'lucide-react'

// Warna teks berdasarkan status perangkat

const STATUS_COLOR: Record<string, string> = {
  'Aktif':      'text-emerald-600',
  'Nonaktif':   'text-red-500',
  'Non Aktif':  'text-red-500',
  'Bermasalah': 'text-amber-500',
}

// Tipe data notifikasi toast

type ToastNotif = {
  id: string
  status_triggered: DeviceStatus | null
  message: string
  device_name: string
  created_at: string
}

export default function DeviceNotifToast() {
  const [queue, setQueue]                   = useState<ToastNotif[]>([])
  const [mounted, setMounted]               = useState(false)
  const [isOpen, setIsOpen]                 = useState(false)
  const [currentIdx, setCurrentIdx]         = useState(0)
  const [contentFading, setContentFading]   = useState(false)
  const supabase                            = createClient()
  const timerRef                            = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimerRef                       = useRef<ReturnType<typeof setTimeout> | null>(null)
  const queueRef                            = useRef<ToastNotif[]>(queue)
  queueRef.current                          = queue
  const deviceNamesCache                    = useRef<Record<string, string>>({})

  // Prefetch nama perangkat saat mount agar lookup 0ms
  useEffect(() => {
    supabase.from('devices').select('id, name').then(({ data }) => {
      if (data) {
        data.forEach(d => {
          deviceNamesCache.current[d.id] = d.name
        })
      }
    })
  }, [supabase])

  // Tutup toast dengan transisi balikan (fade-down 200ms sama persis seperti modal)
  const closeToast = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    setIsOpen(false)
    closeTimerRef.current = setTimeout(() => {
      setMounted(false)
      setQueue([])
      setCurrentIdx(0)
      closeTimerRef.current = null
    }, 200)
  }, [])

  // Tambah notifikasi baru ke antrean
  const enqueueNotif = useCallback((notif: ToastNotif) => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    setQueue(prev => {
      // Hindari duplikasi ID yang sama
      if (prev.some(item => item.id === notif.id)) return prev
      return [...prev, notif]
    })
    setMounted(true)
  }, [])

  // Masukkan ke DOM, lalu jalankan animasi masuk (fade-up cepat 200ms sama persis seperti modal)
  useEffect(() => {
    if (mounted) {
      const timer = setTimeout(() => setIsOpen(true), 20)
      return () => clearTimeout(timer)
    }
  }, [mounted])

  // Rotasi konten berkala dan tutup otomatis
  useEffect(() => {
    if (!isOpen || queue.length === 0) return

    // Setiap notifikasi ditampilkan selama 5 detik
    timerRef.current = setTimeout(() => {
      // Jika masih ada notifikasi berikutnya dalam antrean
      if (currentIdx + 1 < queueRef.current.length) {
        // Transisi fade-up hanya pada konten pesan (popup tetap ada di tempat)
        setContentFading(true)
        setTimeout(() => {
          setCurrentIdx(prev => prev + 1)
          setContentFading(false)
        }, 200)
      } else {
        // Semua notifikasi dalam antrean sudah selesai ditampilkan -> tutup dengan animasi balikan
        closeToast()
      }
    }, 5000)

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [isOpen, currentIdx, closeToast])

  // Berlangganan log notifikasi baru via Supabase Realtime
  useEffect(() => {
    const channel = supabase
      .channel('device-notif-toast')
      .on(
        'postgres_changes',
        {
          event:  'INSERT',
          schema: 'public',
          table:  'notification_logs',
          filter: 'channel=eq.email', // 1 kali per event
        },
        (payload) => {
          const log = payload.new as NotificationLog
          const cachedName = log.device_id ? deviceNamesCache.current[log.device_id] : undefined

          const notif: ToastNotif = {
            id:               log.id,
            status_triggered: log.status_triggered,
            message:          log.message || (log.status_triggered === 'Aktif' ? 'Perangkat aktif. Semua sensor berfungsi normal.' : (log.status_triggered === 'Nonaktif' || (log.status_triggered as string) === 'Non Aktif') ? 'Perangkat nonaktif atau tidak mengirimkan data.' : 'Sensor perangkat bermasalah atau tidak merespons.'),
            device_name:      cachedName || log.device_id || 'Perangkat',
            created_at:       log.created_at,
          }

          // Segera tampilkan notifikasi tanpa menunggu query DB sekunder (0 delay)
          enqueueNotif(notif)

          // Jika nama belum ada di cache, query di latar belakang dan perbarui item
          if (log.device_id && !cachedName) {
            supabase
              .from('devices')
              .select('name')
              .eq('id', log.device_id)
              .single()
              .then(({ data }) => {
                if (data?.name) {
                  deviceNamesCache.current[log.device_id!] = data.name
                  setQueue(prev => prev.map(item =>
                    item.id === log.id ? { ...item, device_name: data.name } : item
                  ))
                }
              })
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [supabase, enqueueNotif])

  // Dismiss manual
  const dismiss = () => {
    closeToast()
  }

  if (!mounted || queue.length === 0) return null

  const current = queue[currentIdx] ?? queue[0]
  const status  = (current.status_triggered as string) === 'Non Aktif' ? 'Nonaktif' : current.status_triggered

  return (
    <div
      className={`
        fixed bottom-6 right-6 z-50 w-76 bg-[#F7F5F2] border border-[#E5E2DC]
        shadow-lg transition-all duration-200 overflow-hidden
        ${isOpen
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-3 pointer-events-none'}
      `}
    >
      {/* Progress countdown bar di bagian atas (dari penuh kiri, habisnya di kanan) */}
      <div className="h-0.5 bg-[#E5E2DC] overflow-hidden w-full">
        <div
          key={currentIdx}
          className="h-full bg-[#2A2A2A] origin-right"
          style={{ animation: 'notif-countdown 5s linear forwards', transformOrigin: 'right' }}
        />
      </div>

      {/* Header — selalu tetap ada selama popup terbuka */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E2DC]">
        <span className="font-mono text-[11px] font-semibold tracking-[0.15em] text-[#8C8C8C] uppercase">
          Notifikasi Perangkat
        </span>
        <div className="flex items-center gap-2">
          {queue.length > 1 && (
            <span className="font-mono text-[10px] text-[#8C8C8C] tabular-nums">
              {currentIdx + 1}/{queue.length}
            </span>
          )}
          <button
            onClick={dismiss}
            className="text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors p-0.5"
            aria-label="Tutup notifikasi"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Konten pesan — hanya bagian ini yang berganti-ganti dengan transisi fade-up */}
      <div
        className={`px-4 py-3 min-h-[72px] flex flex-col justify-center transition-all duration-200 ${
          contentFading
            ? 'opacity-0 translate-y-1'
            : 'opacity-100 translate-y-0'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-[13px] font-semibold text-[#2A2A2A] truncate">
            {current.device_name}
          </span>
          {status && (
            <span className={`text-[12px] font-semibold shrink-0 ${STATUS_COLOR[status] ?? 'text-[#595959]'}`}>
              {status}
            </span>
          )}
        </div>
        <p className="text-[12px] text-[#595959] leading-snug">
          {current.message}
        </p>
      </div>
    </div>
  )
}
