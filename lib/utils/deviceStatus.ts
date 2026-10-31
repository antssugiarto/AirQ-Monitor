import { Device, DeviceStatus } from '@/types'

export function isDeviceOnline(device?: Device | null): boolean {
  if (!device) return false
  if (device.is_active === false) return false
  if (!device.last_seen_at) return false
  return Date.now() - new Date(device.last_seen_at).getTime() < 15 * 1000
}

export function getDeviceOperationalStatus(device?: Device | null): DeviceStatus {
  if (!device || !isDeviceOnline(device)) return 'Nonaktif'
  if (device.sensor_pm25_status === 'Bermasalah' || device.sensor_co_status === 'Bermasalah') {
    return 'Bermasalah'
  }
  return 'Aktif'
}
