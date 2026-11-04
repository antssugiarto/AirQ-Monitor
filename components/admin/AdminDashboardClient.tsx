"use client"

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { DeviceStatus, NotificationLog } from '@/types'
import { DEVICE_OFFLINE_THRESHOLD_MS } from '@/lib/utils/deviceStatus'
import UnreadNotifWidget, { NotifItem } from '@/components/admin/UnreadNotifWidget'

export type DeviceSummary = {
  id: string
  name: string
  last_seen_at: string | null
  sensor_pm25_status?: 'Aktif' | 'Bermasalah' | null
  sensor_co_status?: 'Aktif' | 'Bermasalah' | null
  is_active?: boolean
}

function isOnline(device: DeviceSummary): boolean {
  if (device.is_active === false) return false
  if (!device.last_seen_at) return false
  return Date.now() - new Date(device.last_seen_at).getTime() < DEVICE_OFFLINE_THRESHOLD_MS
}

function getDeviceStatus(device: DeviceSummary): DeviceStatus {
  if (!isOnline(device)) return 'Nonaktif'
  const hasBroken = device.sensor_pm25_status === 'Bermasalah' || device.sensor_co_status === 'Bermasalah'
  return hasBroken ? 'Bermasalah' : 'Aktif'
}

function statusColor(status: string) {
  if (status === 'Aktif')      return 'text-emerald-600'
  if (status === 'Bermasalah') return 'text-amber-500'
  return 'text-red-500'
}

export default function AdminDashboardClient({
  initialDevices,
  initialNotifications,
  initialNotifTodayCount,
}: {
  initialDevices: DeviceSummary[]
  initialNotifications: NotifItem[]
  initialNotifTodayCount: number
}) {
  const [devices, setDevices] = useState<DeviceSummary[]>(initialDevices)
  const [notifications, setNotifications] = useState<NotifItem[]>(initialNotifications)
  const [notifTodayCount, setNotifTodayCount] = useState<number>(initialNotifTodayCount)
  const [, setTick] = useState(0)
  const supabase = createClient()
  const deviceNamesCache = useRef<Record<string, string>>({})

  // Prefill cache nama perangkat
  useEffect(() => {
    devices.forEach(d => {
      deviceNamesCache.current[d.id] = d.name
    })
  }, [devices])

  // Timer interval setiap 3 detik agar status online/offline ter-update otomatis saat waktu berjalan
  useEffect(() => {
    const timer = setInterval(() => {
      setTick(t => t + 1)
    }, 3000)
    return () => clearInterval(timer)
  }, [])

  // Supabase Realtime subscriptions untuk devices dan notification_logs
  useEffect(() => {
    const channel = supabase
      .channel('admin-dashboard-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'devices' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newDev = payload.new as DeviceSummary
            deviceNamesCache.current[newDev.id] = newDev.name
            setDevices(prev => {
              if (prev.some(d => d.id === newDev.id)) return prev
              return [...prev, newDev].sort((a, b) => a.name.localeCompare(b.name))
            })
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as DeviceSummary
            deviceNamesCache.current[updated.id] = updated.name
            setDevices(prev =>
              prev.map(d => (d.id === updated.id ? { ...d, ...updated } : d))
            )
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id: string }).id
            setDevices(prev => prev.filter(d => d.id !== oldId))
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notification_logs',
          filter: 'channel=eq.email',
        },
        (payload) => {
          const log = payload.new as NotificationLog
          const cachedName = log.device_id ? deviceNamesCache.current[log.device_id] : undefined

          const enriched: NotifItem = {
            id: log.id,
            created_at: log.created_at,
            status_triggered: log.status_triggered,
            message: log.message,
            device_id: log.device_id,
            devices: cachedName ? { name: cachedName } : (log.device_id ? { name: log.device_id } : null),
          }

          setNotifications(prev => [enriched, ...prev])

          // Tambah hitungan notifikasi hari ini jika notifikasi masuk pada hari yang sama
          const todayStart = new Date()
          todayStart.setHours(0, 0, 0, 0)
          if (new Date(log.created_at) >= todayStart) {
            setNotifTodayCount(c => c + 1)
          }

          // Fetch nama perangkat jika belum tercache
          if (log.device_id && !cachedName) {
            supabase
              .from('devices')
              .select('name')
              .eq('id', log.device_id)
              .single()
              .then(({ data }) => {
                if (data?.name) {
                  deviceNamesCache.current[log.device_id!] = data.name
                  setNotifications(prev =>
                    prev.map(n =>
                      n.id === log.id ? { ...n, devices: { name: data.name } } : n
                    )
                  )
                }
              })
          }
        }
      )
      .subscribe()

    const broadcastChannel = supabase
      .channel('dashboard:realtime')
      .on('broadcast', { event: 'sensor_update' }, ({ payload }) => {
        if (!payload?.deviceId) return
        const nowIso = new Date().toISOString()
        setDevices(prev =>
          prev.map(d => {
            if (d.id === payload.deviceId) {
              return {
                ...d,
                is_active: payload.status === 'Nonaktif' ? false : true,
                sensor_pm25_status: payload.status === 'Bermasalah' ? 'Bermasalah' : (payload.status === 'Aktif' ? 'Aktif' : d.sensor_pm25_status),
                sensor_co_status: payload.status === 'Bermasalah' ? 'Bermasalah' : (payload.status === 'Aktif' ? 'Aktif' : d.sensor_co_status),
                last_seen_at: nowIso,
              }
            }
            return d
          })
        )
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
      supabase.removeChannel(broadcastChannel)
    }
  }, [supabase])

  const activeCount = devices.filter(d => getDeviceStatus(d) === 'Aktif').length
  const problemCount = devices.filter(d => getDeviceStatus(d) === 'Bermasalah').length

  const stats = [
    { label: 'Total Perangkat', value: devices.length },
    { label: 'Aktif',          value: activeCount,   color: activeCount > 0 ? 'text-emerald-600' : undefined },
    { label: 'Bermasalah',     value: problemCount,  color: problemCount > 0 ? 'text-amber-500' : undefined },
    { label: 'Notifikasi',     value: notifTodayCount },
  ]

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-y-8 mb-10 border-b border-[#E5E2DC] pb-8">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className={`flex flex-col items-center justify-center text-center px-2 md:px-4 border-[#E5E2DC] ${
              i < stats.length - 1 ? 'md:border-r' : ''
            }`}
          >
            <p className="font-mono text-[10px] md:text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase mb-1">
              {s.label}
            </p>
            <p
              className={`font-mono text-[32px] md:text-[40px] font-bold leading-none tracking-tight ${
                s.color ?? 'text-[#2A2A2A]'
              }`}
            >
              {s.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-6 items-start">
        <div className="md:col-span-3 border border-[#E5E2DC]">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5E2DC]">
            <p className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
              Notifikasi Belum Dibaca
            </p>
            <Link
              href="/admin/notifikasi"
              className="font-mono text-[11px] tracking-[0.1em] uppercase text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors duration-200"
            >
              Lihat Semua →
            </Link>
          </div>
          <UnreadNotifWidget notifications={notifications} />
        </div>

        <div className="md:col-span-2 border border-[#E5E2DC]">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5E2DC]">
            <p className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
              Status Perangkat
            </p>
            <Link
              href="/admin/perangkat"
              className="font-mono text-[11px] tracking-[0.1em] uppercase text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors duration-200"
            >
              Kelola →
            </Link>
          </div>

          {devices.length === 0 ? (
            <div className="flex items-center justify-center h-[56px]">
              <p className="text-[13px] text-[#8C8C8C]">Belum ada perangkat terdaftar.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E2DC]">
              {devices.slice(0, 5).map(device => {
                const status = getDeviceStatus(device)
                return (
                  <div
                    key={device.id}
                    className="px-5 h-[56px] flex flex-col justify-center hover:bg-[#EAE8E4] transition-colors duration-150"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-[#2A2A2A] truncate">
                        {device.name}
                      </span>
                      <span className={`text-[13px] font-medium shrink-0 ${statusColor(status)}`}>
                        {status}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-[#8C8C8C] mt-0.5 truncate">
                      {device.id}
                    </p>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
