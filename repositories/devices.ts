import { createAdminClient } from '@/lib/supabase/admin'
import { Device } from '@/types'

export async function getDeviceById(id: string): Promise<Device | null> {
  const supabase = createAdminClient()
  const { data } = await supabase
    .from('devices')
    .select('*')
    .eq('id', id)
    .single()
  return data ?? null
}

export async function updateDeviceLastSeen(id: string): Promise<void> {
  const supabase = createAdminClient()
  await supabase
    .from('devices')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', id)
}
