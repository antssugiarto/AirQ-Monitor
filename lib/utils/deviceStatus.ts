import { Device, DeviceStatus } from '@/types'

export const DEVICE_OFFLINE_THRESHOLD_MS = 45 * 1000

export function isDeviceOnline(device?: Device | null, latestReadingTime?: string | null): boolean {
  if (!device) return false

  // Jika perangkat secara eksplisit diset nonaktif (misal via setDeviceOffline atau broadcast realtime offline)
  if (device.is_active === false) return false

  const deviceTime = device.last_seen_at ? new Date(device.last_seen_at).getTime() : 0
  const readingTime = latestReadingTime ? new Date(latestReadingTime).getTime() : 0
  const mostRecentTime = Math.max(deviceTime, readingTime)

  if (mostRecentTime === 0) return false

  // Jika ada pembacaan atau ping dalam 45 detik terakhir, perangkat sedang online
  return (Date.now() - mostRecentTime < DEVICE_OFFLINE_THRESHOLD_MS)
}

export function getDeviceOperationalStatus(device?: Device | null, latestReadingTime?: string | null): DeviceStatus {
  if (!device || !isDeviceOnline(device, latestReadingTime)) return 'Nonaktif'
  if (device.sensor_pm25_status === 'Bermasalah' || device.sensor_co_status === 'Bermasalah') {
    return 'Bermasalah'
  }
  return 'Aktif'
}
