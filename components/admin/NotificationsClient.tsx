"use client"

import { useState, useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, Search, Mail, MailOpen, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { NotificationLog } from '@/types'

const READ_IDS_KEY = 'notif_read_ids'

type NotifLog = {
  id: string
  created_at: string
  status_triggered: string | null
  message: string | null
  devices: { name: string } | null
}

function StatusText({ status }: { status: string | null }) {
  if (!status) return <span className="text-[13px] text-[#8C8C8C]">—</span>
  const displayStatus = status === 'Non Aktif' ? 'Nonaktif' : status
  const color =
    displayStatus === 'Aktif'      ? 'text-emerald-600' :
    displayStatus === 'Bermasalah' ? 'text-amber-500'   : 'text-red-500'
  return <span className={`text-[13px] font-medium ${color}`}>{displayStatus}</span>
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

function saveReadIds(ids: Set<string>): void {
  localStorage.setItem(READ_IDS_KEY, JSON.stringify([...ids]))
  window.dispatchEvent(new Event('storage'))
}

export default function NotificationsClient({ initialLogs }: { initialLogs: NotifLog[] }) {
  const [logs, setLogs]         = useState<NotifLog[]>(initialLogs)
  const [search, setSearch]     = useState('')
  const [currentPage, setPage]  = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sortCol, setSortCol]   = useState<string | null>(null)
  const [sortDir, setSortDir]   = useState<'asc' | 'desc'>('asc')
  const [readIds, setReadIds]   = useState<Set<string>>(new Set())
  const supabase                = createClient()
  const deviceNamesCache        = useRef<Record<string, string>>({})

  // Prefetch devices cache
  useEffect(() => {
    supabase.from('devices').select('id, name').then(({ data }) => {
      if (data) {
        data.forEach(d => {
          deviceNamesCache.current[d.id] = d.name
        })
      }
    })
  }, [supabase])

  // Load read IDs dari localStorage saat mount
  useEffect(() => {
    setReadIds(getReadIds())
    const sync = () => setReadIds(getReadIds())
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  // Realtime updates
  useEffect(() => {
    const channel = supabase
      .channel('notif-page-logs')
      .on(
        'postgres_changes',
        {
          event:  'INSERT',
          schema: 'public',
          table:  'notification_logs',
          filter: 'channel=eq.email',
        },
        (payload) => {
          const log = payload.new as NotificationLog
          const cachedName = log.device_id ? deviceNamesCache.current[log.device_id] : undefined

          const enriched: NotifLog = {
            id:               log.id,
            created_at:       log.created_at,
            status_triggered: log.status_triggered,
            message:          log.message,
            devices:          cachedName ? { name: cachedName } : (log.device_id ? { name: log.device_id } : null),
          }

          setLogs(prev => [enriched, ...prev])

          if (log.device_id && !cachedName) {
            supabase.from('devices').select('name').eq('id', log.device_id).single().then(({ data }) => {
              if (data?.name) {
                deviceNamesCache.current[log.device_id!] = data.name
                setLogs(prev => prev.map(n => n.id === log.id ? { ...n, devices: { name: data.name } } : n))
              }
            })
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [supabase])

  const isUnread = (log: NotifLog) => !readIds.has(log.id)

  const markRead = (id: string) => {
    const next = new Set(readIds)
    next.add(id)
    setReadIds(next)
    saveReadIds(next)
  }

  const markUnread = (id: string) => {
    const next = new Set(readIds)
    next.delete(id)
    setReadIds(next)
    saveReadIds(next)
  }

  const handleSort = (col: string) => {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('asc') }
  }

  const filtered = logs.filter(log => {
    const s = search.toLowerCase()
    return (
      (log.devices?.name ?? '').toLowerCase().includes(s) ||
      (log.status_triggered ?? '').toLowerCase().includes(s) ||
      (log.message ?? '').toLowerCase().includes(s) ||
      new Date(log.created_at).toLocaleString('id-ID').toLowerCase().includes(s)
    )
  })

  const sorted = [...filtered].sort((a, b) => {
    if (!sortCol) return 0
    let aVal: string | number = ''
    let bVal: string | number = ''
    if (sortCol === 'waktu')    { aVal = a.created_at; bVal = b.created_at }
    if (sortCol === 'perangkat'){ aVal = a.devices?.name ?? ''; bVal = b.devices?.name ?? '' }
    if (sortCol === 'status')   { aVal = a.status_triggered ?? ''; bVal = b.status_triggered ?? '' }
    if (sortCol === 'no')       { aVal = logs.findIndex(l => l.id === a.id); bVal = logs.findIndex(l => l.id === b.id) }

    if (aVal < bVal) return sortDir === 'asc' ? -1 : 1
    if (aVal > bVal) return sortDir === 'asc' ? 1 : -1
    return 0
  })

  const totalPages = Math.ceil(sorted.length / pageSize) || 1
  const safePage   = Math.min(currentPage, totalPages) || 1
  const startIndex = (safePage - 1) * pageSize
  const paginated  = sorted.slice(startIndex, startIndex + pageSize)

  return (
    <>
      <div className="pb-6 md:pb-8 border-b border-[#E5E2DC] mb-8">
        <p className="font-mono text-[11px] md:text-[12px] font-medium tracking-[0.2em] text-[#8C8C8C] uppercase mb-2">
          Pusat Informasi
        </p>
        <h1 className="text-[26px] md:text-[32px] font-bold text-[#2A2A2A] leading-tight tracking-tight">
          Riwayat Notifikasi
        </h1>
        <p className="text-[14px] md:text-[15px] font-normal text-[#595959] leading-relaxed mt-2">
          Daftar seluruh rekaman notifikasi perubahan status perangkat atau peringatan sistem.
        </p>
      </div>

      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div className="relative w-full max-w-xs min-w-[160px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8C8C8C] pointer-events-none" />
          <input
            type="text"
            placeholder="Cari notifikasi..."
            className="w-full h-9 pl-9 pr-4 border border-[#E5E2DC] bg-white text-[13px] text-[#2A2A2A] placeholder:text-[#8C8C8C] focus:outline-none focus:border-[#2A2A2A] transition-colors duration-200"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1) }}
          />
        </div>
      </div>

      <div className="border border-[#E5E2DC]">
        <div className="overflow-x-auto">
          <table className="w-full text-left min-w-[700px]">
            <thead>
              <tr className="border-b border-[#E5E2DC]">
                <th className="px-5 py-3.5 text-left w-16">
                  <div className="flex items-center gap-1.5 select-none whitespace-nowrap">
                    <span className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">No</span>
                  </div>
                </th>
                <th className="px-5 py-3.5 text-left w-48 cursor-pointer hover:bg-[#EAE8E4] transition-colors duration-150" onClick={() => handleSort('waktu')}>
                  <div className="flex items-center gap-1.5 select-none whitespace-nowrap">
                    <span className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">Waktu</span>
                    {sortCol === 'waktu' ? (sortDir === 'asc' ? <ArrowUp className="h-3 w-3 text-[#2A2A2A]" /> : <ArrowDown className="h-3 w-3 text-[#2A2A2A]" />) : <ArrowUpDown className="h-3 w-3 text-[#8C8C8C]" />}
                  </div>
                </th>
                <th className="px-5 py-3.5 text-left w-56 cursor-pointer hover:bg-[#EAE8E4] transition-colors duration-150" onClick={() => handleSort('perangkat')}>
                  <div className="flex items-center gap-1.5 select-none whitespace-nowrap">
                    <span className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">Perangkat</span>
                    {sortCol === 'perangkat' ? (sortDir === 'asc' ? <ArrowUp className="h-3 w-3 text-[#2A2A2A]" /> : <ArrowDown className="h-3 w-3 text-[#2A2A2A]" />) : <ArrowUpDown className="h-3 w-3 text-[#8C8C8C]" />}
                  </div>
                </th>
                <th className="px-5 py-3.5 text-left w-36 cursor-pointer hover:bg-[#EAE8E4] transition-colors duration-150" onClick={() => handleSort('status')}>
                  <div className="flex items-center gap-1.5 select-none whitespace-nowrap">
                    <span className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">Status</span>
                    {sortCol === 'status' ? (sortDir === 'asc' ? <ArrowUp className="h-3 w-3 text-[#2A2A2A]" /> : <ArrowDown className="h-3 w-3 text-[#2A2A2A]" />) : <ArrowUpDown className="h-3 w-3 text-[#8C8C8C]" />}
                  </div>
                </th>
                <th className="px-5 py-3.5 text-left">
                  <div className="flex items-center gap-1.5 select-none whitespace-nowrap">
                    <span className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">Pesan</span>
                  </div>
                </th>
                <th className="px-5 py-3.5 text-center w-24">
                  <span className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E2DC]">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 h-[56px] text-center text-[13px] text-[#8C8C8C]">
                    {search ? 'Tidak ada data ditemukan.' : 'Belum ada notifikasi.'}
                  </td>
                </tr>
              ) : (
                paginated.map((log, i) => {
                  const unread = isUnread(log)
                  const rowNum = (safePage - 1) * pageSize + i + 1
                  return (
                    <tr key={log.id} className={`h-[56px] transition-colors duration-150 ${unread ? 'bg-[#F0EDE8] hover:bg-[#EAE8E4]' : 'hover:bg-[#EAE8E4]'}`}>
                      <td className={`px-5 font-mono text-[12px] tabular-nums ${unread ? 'text-[#2A2A2A] font-semibold' : 'text-[#8C8C8C]'}`}>{rowNum}</td>
                      <td className={`px-5 font-mono text-[12px] whitespace-nowrap ${unread ? 'text-[#595959] font-semibold' : 'text-[#8C8C8C]'}`}>
                        {new Date(log.created_at).toLocaleString('id-ID')}
                      </td>
                      <td className={`px-5 text-[13px] ${unread ? 'font-semibold text-[#2A2A2A]' : 'font-medium text-[#2A2A2A]'}`}>
                        {log.devices?.name || '-'}
                      </td>
                      <td className="px-5"><StatusText status={log.status_triggered} /></td>
                      <td className={`px-5 text-[13px] ${unread ? 'text-[#595959] font-medium' : 'text-[#595959]'}`}>
                        {log.message || getDefaultNotifMessage(log.status_triggered)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-center gap-0.5">
                          {unread ? (
                            <button
                              onClick={() => markRead(log.id)}
                              title="Tandai sudah dibaca"
                              className="h-7 w-7 flex items-center justify-center text-[#8C8C8C] hover:text-[#2A2A2A] hover:bg-[#DCD9D4] transition-colors duration-150"
                            >
                              <MailOpen className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              onClick={() => markUnread(log.id)}
                              title="Tandai belum dibaca"
                              className="h-7 w-7 flex items-center justify-center text-[#8C8C8C] hover:text-[#2A2A2A] hover:bg-[#DCD9D4] transition-colors duration-150"
                            >
                              <Mail className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Paginasi */}
        <div className="px-5 py-3.5 border-t border-[#E5E2DC] flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-[13px] text-[#595959]">
            <span>Menampilkan</span>
            <select
              value={pageSize}
              onChange={e => { setPageSize(Number(e.target.value)); setPage(1) }}
              className="h-7 px-2 border border-[#E5E2DC] bg-white text-[#2A2A2A] text-[12px] focus:outline-none focus:border-[#2A2A2A] transition-colors"
            >
              {[5, 10, 25, 50].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <span>dari {sorted.length} notifikasi</span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={safePage === 1}
              className="h-7 w-7 border border-[#E5E2DC] flex items-center justify-center text-[#8C8C8C] hover:bg-[#EAE8E4] disabled:opacity-30 disabled:cursor-not-allowed transition-colors duration-150">
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
              <button key={page} onClick={() => setPage(page)}
                className={`h-7 w-7 text-[12px] font-mono font-medium transition-colors duration-150 ${page === safePage ? 'bg-[#2A2A2A] text-white' : 'border border-[#E5E2DC] text-[#595959] hover:bg-[#EAE8E4]'}`}>
                {page}
              </button>
            ))}
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={safePage === totalPages}
              className="h-7 w-7 border border-[#E5E2DC] flex items-center justify-center text-[#8C8C8C] hover:bg-[#EAE8E4] disabled:opacity-30 disabled:cursor-not-allowed transition-colors duration-150">
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
