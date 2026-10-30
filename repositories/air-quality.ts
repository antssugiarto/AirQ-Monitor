import { createAdminClient } from '@/lib/supabase/admin'
import { AirQualityResult } from '@/types'

type InsertParams = Omit<AirQualityResult, 'id' | 'created_at'>

export async function insertAirQualityResult(params: InsertParams): Promise<AirQualityResult> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('air_quality_results')
    .insert([params])
    .select()
    .single()

  if (error) throw new Error(error.message)
  return data as AirQualityResult
}
