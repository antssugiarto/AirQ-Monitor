import { SupabaseClient } from '@supabase/supabase-js'
import { evaluateAirQuality } from '@/lib/fuzzy'

export interface LastValidReading {
  deviceId: string
  fuzzyScore: number
  status: string
  pm25: number
  co: number
  timestamp: string | null
}

/**
 * Mengambil pembacaan sensor valid terakhir per perangkat dari database.
 * Digunakan untuk mengisi lastValidRef di WeatherHero & RekomendasiMitigasiClient saat SSR/refresh,
 * sehingga tampilan tidak berubah-ubah ketika perangkat sedang nonaktif atau bermasalah.
 *
 * "Valid" = pm25 > 0 dan co > 0 (bukan NaN / nol kiriman firmware saat sensor rusak/lepas).
 */
export async function loadLastValidReadings(
  supabase: SupabaseClient,
  deviceIds: string[]
): Promise<Record<string, LastValidReading>> {
  if (!deviceIds.length) return {}

  const result: Record<string, LastValidReading> = {}

  await Promise.all(deviceIds.map(async (deviceId) => {
    const { data: reading } = await supabase
      .from('sensor_readings')
      .select('pm25, co, created_at')
      .eq('device_id', deviceId)
      .gt('pm25', 0)
      .gt('co', 0)
      .lte('pm25', 2000)
      .lte('co', 200000)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (reading) {
      const fuzzy = evaluateAirQuality(Number(reading.pm25), Number(reading.co))
      result[deviceId] = {
        deviceId,
        fuzzyScore: fuzzy.score,
        status: fuzzy.status,
        pm25: Number(reading.pm25),
        co: Number(reading.co),
        timestamp: reading.created_at ?? null,
      }
    }
  }))

  return result
}
