import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { setDeviceOffline } from '@/services/sensor'
import { DEVICE_OFFLINE_THRESHOLD_MS } from '@/lib/utils/deviceStatus'

const MIN_CHECK_INTERVAL_MS = 2000

let lastCheckTimestamp = 0

async function checkOfflineDevices() {
  const now = Date.now()

  // Batasi eksekusi kueri minimal 2 detik agar efisien dan tidak membebani database
  if (now - lastCheckTimestamp < MIN_CHECK_INTERVAL_MS) {
    return { checked: 0, offlineCount: 0, throttled: true }
  }
  lastCheckTimestamp = now

  const supabase = createAdminClient()

  // Ambil semua perangkat yang masih berstatus is_active = true
  const { data: devices } = await supabase
    .from('devices')
    .select('id, name, last_seen_at, is_active')
    .eq('is_active', true)

  if (!devices || devices.length === 0) {
    return { checked: 0, offlineCount: 0 }
  }

  let offlineCount = 0

  for (const device of devices) {
    const lastSeen = device.last_seen_at ? new Date(device.last_seen_at).getTime() : 0
    const isOffline = (now - lastSeen) > DEVICE_OFFLINE_THRESHOLD_MS

    if (isOffline) {
      await setDeviceOffline(device.id)
      offlineCount++
    }
  }

  return { checked: devices.length, offlineCount }
}

export async function GET() {
  const result = await checkOfflineDevices()
  return NextResponse.json(result)
}

export async function POST() {
  const result = await checkOfflineDevices()
  return NextResponse.json(result)
}
