import { createClient } from '@/lib/supabase/server'
import NotificationsClient from '@/components/admin/NotificationsClient'

export const revalidate = 0

// Halaman riwayat notifikasi admin — menampilkan 200 log terakhir
export default async function AdminNotificationsPage() {
  const supabase = await createClient()

  const { data: logs } = await supabase
    .from('notification_logs')
    .select('*, devices(name)')
    .eq('channel', 'email')
    .in('status_triggered', ['Aktif', 'Nonaktif', 'Non Aktif', 'Bermasalah'])
    .order('created_at', { ascending: false })
    .limit(200)

  return <NotificationsClient initialLogs={logs ?? []} />
}
