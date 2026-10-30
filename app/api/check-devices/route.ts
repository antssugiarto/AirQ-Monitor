import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendAdminNotification } from '@/services/notification'
import { DeviceStatus } from '@/types'

// Endpoint ini dipanggil secara periodik (mis. setiap menit via cron eksternal)
// untuk mendeteksi perangkat yang sudah lama tidak mengirim data (Nonaktif).
// Bisa dipanggil dari browser admin, cron job, atau webhook eksternal.

const OFFLINE_THRESHOLD_MS = 5 * 60 * 1000

export async function POST(req: NextRequest) {
  // Proteksi sederhana: hanya bisa dipanggil dengan service role key
  const auth = req.headers.get('authorization')
  if (auth !== `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = createAdminClient()

  // Ambil semua perangkat aktif beserta lokasi dan sensor status
  const { data: devices } = await supabase
    .from('devices')
    .select('id, name, last_seen_at, sensor_pm25_status, sensor_co_status')
    .eq('is_active', true)

  if (!devices || devices.length === 0) {
    return NextResponse.json({ checked: 0, notified: 0 })
  }

  // Ambil email + telegram admin
  const { data: adminUser } = await supabase
    .from('users')
    .select('email, telegram_chat_id')
    .limit(1)
    .single()

  const recipientEmail  = adminUser?.email          ?? ''
  const telegramChatId  = adminUser?.telegram_chat_id ?? null

  if (!recipientEmail) {
    return NextResponse.json({ error: 'Admin email tidak ditemukan.' }, { status: 500 })
  }

  const now = Date.now()
  let notified = 0

  for (const device of devices) {
    const lastSeen      = device.last_seen_at ? new Date(device.last_seen_at).getTime() : 0
    const isOffline     = now - lastSeen > OFFLINE_THRESHOLD_MS
    const prevStatus: DeviceStatus =
      (device.sensor_pm25_status === 'Bermasalah' || device.sensor_co_status === 'Bermasalah')
        ? 'Bermasalah'
        : 'Aktif'

    // Hanya kirim notifikasi jika device baru saja jadi Nonaktif (belum pernah di-mark)
    // Gunakan last_seen_at sebagai proxy: jika tepat di ambang batas (±30s), kirim
    const justWentOffline = isOffline && lastSeen > 0 && (now - lastSeen < OFFLINE_THRESHOLD_MS + 60_000)

    if (justWentOffline && prevStatus === 'Aktif') {
      await sendAdminNotification({
        deviceId:       device.id,
        deviceName:     device.name,
        status:         'Nonaktif',
        message:        'Perangkat nonaktif atau tidak mengirimkan data.',
        recipientEmail,
        telegramChatId,
      })
      notified++
    }
  }

  return NextResponse.json({ checked: devices.length, notified })
}
