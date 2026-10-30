import { createAdminClient } from '@/lib/supabase/admin'
import { NotificationLog, NotificationChannel, DeviceStatus } from '@/types'

type InsertParams = {
  device_id?: string | null
  air_quality_result_id?: string | null
  channel: NotificationChannel
  status_triggered?: DeviceStatus | null
  message: string
  is_success: boolean
}

export async function insertNotificationLog(params: InsertParams): Promise<NotificationLog> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('notification_logs')
    .insert([params])
    .select()
    .single()

  if (error) throw new Error(error.message)
  return data as NotificationLog
}

export async function getRecentNotificationLogs(limit = 20): Promise<NotificationLog[]> {
  const supabase = createAdminClient()
  const { data } = await supabase
    .from('notification_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)

  return (data as NotificationLog[]) ?? []
}
