import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import AdminLayoutClient from '@/components/layout/AdminLayoutClient'
import NotificationDropdown from '@/components/layout/NotificationDropdown'
import UserDropdown from '@/components/layout/UserDropdown'
import { createClient } from '@/lib/supabase/server'

const IDLE_TIMEOUT_MS = 15 * 60 * 1000 // 15 menit

// Layout untuk semua halaman admin — berisi sidebar, topbar, dan konten halaman
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  // Jika tidak ada user yang terotentikasi, tolak seketika dari server
  if (!user) {
    redirect('/login')
  }

  // Cek apakah sesi idle sudah lewat dari 15 menit
  const cookieStore = await cookies()
  const lastActivity = cookieStore.get('airq_last_activity')?.value
  if (lastActivity && (Date.now() - parseInt(lastActivity, 10)) > IDLE_TIMEOUT_MS) {
    redirect('/login')
  }

  // Ambil nama lengkap dan username dari tabel users
  let fullName = 'Administrator'
  let username = user.email?.split('@')[0] || 'admin'

  const { data: dbUser } = await supabase
    .from('users')
    .select('full_name, username')
    .eq('id', user.id)
    .single()

  if (dbUser?.full_name) fullName = dbUser.full_name
  if (dbUser?.username) username = dbUser.username


  const { data: notifications } = await supabase
    .from('notification_logs')
    .select('*, devices(name)')
    .eq('channel', 'email')
    .in('status_triggered', ['Aktif', 'Nonaktif', 'Non Aktif', 'Bermasalah'])
    .order('created_at', { ascending: false })
    .limit(5)

  const topbarRight = (
    <>
      <NotificationDropdown notifications={notifications || []} />
      <UserDropdown fullName={fullName} username={username} />
    </>
  )

  return (
    <AdminLayoutClient topbarRight={topbarRight}>
      {children}
    </AdminLayoutClient>
  )
}
