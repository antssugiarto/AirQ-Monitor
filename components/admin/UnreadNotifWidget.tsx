"use client"

import { useState, useEffect } from 'react'

const READ_IDS_KEY = 'notif_read_ids'

export type NotifItem = {
  id: string
  created_at: string
  status_triggered: string | null
  message: string | null
  device_id: string | null
  devices?: { name: string } | null
}

function formatTime(sentAt: string): string {
  const now  = new Date()
  const sent = new Date(sentAt)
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
  return 'text-red-500'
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

export default function UnreadNotifWidget({ notifications }: { notifications: NotifItem[] }) {
  const [readIds, setReadIds] = useState<Set<string>>(new Set())
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setReadIds(getReadIds())
    setMounted(true)
    const sync = () => setReadIds(getReadIds())
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  const unread = mounted
    ? notifications.filter(n => !readIds.has(n.id)).slice(0, 5)
    : []

  return (
    <>
      {unread.length === 0 ? (
        <div className="flex items-center justify-center h-[56px]">
          <p className="text-[13px] text-[#8C8C8C]">
            {mounted ? 'Semua notifikasi sudah dibaca.' : 'Belum ada riwayat notifikasi.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#E5E2DC]">
          {unread.map(n => (
            <div key={n.id} className="px-5 h-[56px] flex flex-col justify-center hover:bg-[#EAE8E4] transition-colors duration-150">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[13px] font-semibold text-[#2A2A2A] truncate">
                    {n.devices?.name ?? n.device_id}
                  </span>
                  <span className="text-[#DCD9D4] text-[10px] shrink-0">•</span>
                  <span className={`text-[13px] font-medium shrink-0 ${statusColor(n.status_triggered)}`}>
                    {n.status_triggered === 'Non Aktif' ? 'Nonaktif' : n.status_triggered}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#8C8C8C] whitespace-nowrap tabular-nums shrink-0">
                  {formatTime(n.created_at)}
                </span>
              </div>
              <p className="text-[12px] text-[#595959] mt-1 truncate">
                {n.message || getDefaultNotifMessage(n.status_triggered)}
              </p>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
