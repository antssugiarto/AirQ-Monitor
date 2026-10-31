import { Device, DeviceStatus } from '@/types'

export function isDeviceOnline(device?: Device | null, latestReadingTime?: string | null): boolean {
  if (!device) return false

  const deviceTime = device.last_seen_at ? new Date(device.last_seen_at).getTime() : 0
  const readingTime = latestReadingTime ? new Date(latestReadingTime).getTime() : 0
  const mostRecentTime = Math.max(deviceTime, readingTime)

  if (mostRecentTime === 0) return false

  // Jika ada pembacaan atau ping dalam 15 detik terakhir, perangkat pasti sedang online
  const isRecentlySeen = Date.now() - mostRecentTime < 15 * 1000
  if (isRecentlySeen) return true

  // Jika tidak ada data baru dan is_active diset false
  if (device.is_active === false) return false

  return false
}

export function getDeviceOperationalStatus(device?: Device | null, latestReadingTime?: string | null): DeviceStatus {
  if (!device || !isDeviceOnline(device, latestReadingTime)) return 'Nonaktif'
  if (device.sensor_pm25_status === 'Bermasalah' || device.sensor_co_status === 'Bermasalah') {
    return 'Bermasalah'
  }
  return 'Aktif'
}
