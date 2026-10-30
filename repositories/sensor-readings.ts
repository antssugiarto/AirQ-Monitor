import { createAdminClient } from '@/lib/supabase/admin'
import { SensorReading } from '@/types'

export async function insertSensorReading(params: {
  device_id: string
  pm25: number
  co: number
}): Promise<SensorReading> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('sensor_readings')
    .insert([params])
    .select()
    .single()

  if (error) throw new Error(error.message)
  return data as SensorReading
}
