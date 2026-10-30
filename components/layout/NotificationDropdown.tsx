"use client"

import { useState, useRef, useEffect } from "react"
import Link from "next/link"
import { Bell } from "lucide-react"
import { createClient } from "@/lib/supabase/client"

const READ_IDS_KEY = 'notif_read_ids'

type NotifLog = {
  id: string
  created_at: string
  status_triggered: string | null
  device_id: string | null
  message: string
  devices?: { name: string } | null
}

function formatTime(createdAt: string): string {
  const now  = new Date()
  const sent = new Date(createdAt)
  const isToday =
    now.getFullYear() === sent.getFullYear() &&
    now.getMonth()    === sent.getMonth()    &&
    now.getDate()     === sent.getDate()
  return isToday
    ? sent.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    : sent.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

function statusColor(status: string | null) {
  if (status === 'Aktif')      return 'text-emerald-600'
  if (status === 'Bermasalah') return 'text-amber-500'
  if (status === 'Nonaktif' || status === 'Non Aktif') return 'text-red-500'
  return 'text-[#595959]'
}

function getDefaultNotifMessage(status: string | null): string {
  if (status === 'Aktif') return 'Perangkat aktif. Semua sensor berfungsi normal.'
  if (status === 'Nonaktif' || status === 'Non Aktif') return 'Perangkat nonaktif atau tidak mengirimkan data.'
  return 'Sensor perangkat bermasalah atau tidak merespons.'
}

function getReadIds(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_IDS_KEY)
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set()
  } catch {
    return new Set()
  }
}

export default function NotificationDropdown({ notifications: initialNotifications = [] }: { notifications?: NotifLog[] }) {
  const [isOpen, setIsOpen]               = useState(false)
  const [readIds, setReadIds]             = useState<Set<string>>(new Set())
  const [notifications, setNotifications] = useState<NotifLog[]>(initialNotifications)
  const dropdownRef                       = useRef<HTMLDivElement>(null)
  const supabase                          = createClient()
  const deviceNamesCache                  = useRef<Record<string, string>>({})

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

  // Sync readIds dari localStorage
  useEffect(() => {
    setReadIds(getReadIds())
    const sync = () => setReadIds(getReadIds())
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  // Tutup saat klik luar
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setIsOpen(false)
    }
    document.addEventListener("mousedown", handleOutsideClick)
    return () => document.removeEventListener("mousedown", handleOutsideClick)
  }, [])

  // Supabase Realtime: prepend notif baru ke list secara instan
  useEffect(() => {
    const channel = supabase
      .channel('notif-dropdown')
      .on(
        'postgres_changes',
        {
          event:  'INSERT',
          schema: 'public',
          table:  'notification_logs',
          filter: 'channel=eq.email',
        },
        (payload) => {
          const log = payload.new as NotifLog
          const cachedName = log.device_id ? deviceNamesCache.current[log.device_id] : undefined

          const enriched: NotifLog = {
            ...log,
            devices: cachedName ? { name: cachedName } : (log.device_id ? { name: log.device_id } : null),
          }

          // Segera tambahkan ke list notifikasi (0 delay)
          setNotifications(prev => [enriched, ...prev].slice(0, 20))

          // Ambil nama device jika belum ada di cache
          if (log.device_id && !cachedName) {
            supabase.from('devices').select('name').eq('id', log.device_id).single().then(({ data }) => {
              if (data?.name) {
                deviceNamesCache.current[log.device_id!] = data.name
                setNotifications(prev => prev.map(n => n.id === log.id ? { ...n, devices: { name: data.name } } : n))
              }
            })
          }
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [supabase])

  const unreadCount = notifications.filter(n => !readIds.has(n.id)).length

  return (
    <div className="relative h-full flex items-center" ref={dropdownRef}>
      {/* Bell button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors duration-200"
        aria-label="Notifikasi"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-red-500" />
        )}
      </button>

      {/* Dropdown panel */}
      <div
        className={`absolute right-0 top-full mt-0 bg-[#F7F5F2] border border-[#E5E2DC] z-50 overflow-hidden flex flex-col origin-top-right transition-all duration-200 ${isOpen ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto' : 'opacity-0 scale-95 -translate-y-1 pointer-events-none'}`}
        style={{ width: '18rem' }}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#E5E2DC] flex justify-between items-center">
          <span className="font-mono text-[11px] font-semibold tracking-[0.15em] text-[#8C8C8C] uppercase">Notifikasi</span>
          {unreadCount > 0 && (
            <span className="font-mono text-[11px] font-medium text-red-500">{unreadCount} Baru</span>
          )}
        </div>

        {/* List */}
        <div className="flex flex-col divide-y divide-[#E5E2DC] max-h-72 overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="px-4 h-[56px] flex flex-col justify-center text-center text-[#8C8C8C] text-[13px]">Belum ada notifikasi</div>
          ) : (
            notifications.map(notif => (
              <div key={notif.id} className="px-4 h-[56px] flex flex-col justify-center hover:bg-[#EAE8E4] transition-colors duration-150">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="text-[13px] font-medium text-[#2A2A2A] truncate">
                      {notif.devices?.name || notif.device_id || '—'}
                    </span>
                    {notif.status_triggered && (
                      <>
                        <span className="text-[#DCD9D4] text-[10px] shrink-0">•</span>
                        <span className={`text-[12px] font-medium shrink-0 ${statusColor(notif.status_triggered)}`}>
                          {notif.status_triggered === 'Non Aktif' ? 'Nonaktif' : notif.status_triggered}
                        </span>
                      </>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-[#8C8C8C] whitespace-nowrap shrink-0 tabular-nums">
                    {formatTime(notif.created_at)}
                  </span>
                </div>
                <p className="text-[12px] text-[#595959] mt-0.5 leading-snug line-clamp-2">
                  {notif.message || getDefaultNotifMessage(notif.status_triggered)}
                </p>
              </div>
            ))
          )}
        </div>

        {/* Footer link */}
        <Link
          href="/admin/notifikasi"
          onClick={() => setIsOpen(false)}
          className="px-4 py-3 text-center font-mono text-[11px] font-medium tracking-[0.1em] uppercase text-[#595959] hover:bg-[#EAE8E4] border-t border-[#E5E2DC] transition-colors duration-150 block"
        >
          Lihat Semua
        </Link>
      </div>
    </div>
  )
}
