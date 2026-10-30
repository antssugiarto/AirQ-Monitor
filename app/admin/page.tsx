import { createClient } from '@/lib/supabase/server'
import AdminDashboardClient, { DeviceSummary } from '@/components/admin/AdminDashboardClient'
import { NotifItem } from '@/components/admin/UnreadNotifWidget'

export const dynamic = 'force-dynamic'

export default async function AdminBerandaPage() {
  const supabase = await createClient()

  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)

  const [{ data: devices }, { data: notifications }, { count: notifTodayCount }] = await Promise.all([
    supabase
      .from('devices')
      .select('id, name, last_seen_at, sensor_pm25_status, sensor_co_status, is_active')
      .order('name'),
    supabase
      .from('notification_logs')
      .select('id, created_at, status_triggered, message, device_id, devices(name)')
      .eq('channel', 'email')
      .in('status_triggered', ['Aktif', 'Nonaktif', 'Non Aktif', 'Bermasalah'])
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('notification_logs')
      .select('*', { count: 'exact', head: true })
      .eq('channel', 'email')
      .gte('created_at', todayStart.toISOString()),
  ])

  return (
    <>
      {/* Page Header */}
      <div className="pb-6 md:pb-8 border-b border-[#E5E2DC] mb-8">
        <p className="font-mono text-[11px] md:text-[12px] font-medium tracking-[0.2em] text-[#8C8C8C] uppercase mb-2">
          Panel Kontrol
        </p>
        <h1 className="text-[26px] md:text-[32px] font-bold text-[#2A2A2A] leading-tight tracking-tight">
          Beranda
        </h1>
        <p className="text-[14px] md:text-[15px] font-normal text-[#595959] leading-relaxed mt-2">
          Ringkasan kondisi sistem pemantauan kualitas udara.
        </p>
      </div>

      <AdminDashboardClient
        initialDevices={(devices ?? []) as DeviceSummary[]}
        initialNotifications={(notifications ?? []) as unknown as NotifItem[]}
        initialNotifTodayCount={notifTodayCount ?? 0}
      />
    </>
  )
}

