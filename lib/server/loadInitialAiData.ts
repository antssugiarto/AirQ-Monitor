import { SupabaseClient } from '@supabase/supabase-js'
import { evaluateAirQuality } from '@/lib/fuzzy'
import { AdaptiveProtocolItem } from '@/lib/constants/recommendations'

export type InitialAiData = Record<
  string,
  {
    narrative: string
    recommendations: Record<string, string[]>
    protocols?: Record<string, AdaptiveProtocolItem[]> | null
  }
>

/**
 * Memuat data rekomendasi AI awal dari database untuk SSR.
 * Menggabungkan cache Regulasi (by result_id/device_id) dan Waktu Nyata (by cache_key).
 *
 * @param supabase - Admin Supabase client
 * @param recentResults - Hasil air_quality_results terbaru (sudah dimuat sebelumnya)
 * @param lastValidReadings - Pembacaan sensor valid terakhir per perangkat (opsional, untuk seed saat device nonaktif)
 */
export async function loadInitialAiData(
  supabase: SupabaseClient,
  recentResults: Array<{
    id: string
    device_id: string
    status: string
    sensor_readings?: { pm25?: number | null; co?: number | null } | null
  }> | null,
  lastValidReadings?: Record<string, { fuzzyScore: number; status: string; pm25: number; co: number }>
): Promise<InitialAiData> {
  const initialAiData: InitialAiData = {}

  // Hitung cache_key waktu nyata per perangkat (format: rt_{device_id}_{status}_{bucket})
  const realtimeCacheKeys: string[] = []
  const seenDevices = new Set<string>()

  // Prioritas: gunakan lastValidReadings jika tersedia (lebih akurat saat device nonaktif)
  if (lastValidReadings) {
    for (const [deviceId, v] of Object.entries(lastValidReadings)) {
      if (v.pm25 > 0 && v.co > 0) {
        const key = `rt_${deviceId}_${v.status}_${Math.floor(v.fuzzyScore / 10) * 10}`
        realtimeCacheKeys.push(key)
        seenDevices.add(deviceId)
      }
    }
  }

  // Fallback dari recentResults untuk device yang belum tercakup di atas
  if (recentResults) {
    for (const r of recentResults) {
      if (seenDevices.has(r.device_id)) continue
      seenDevices.add(r.device_id)
      const pm25 = r.sensor_readings?.pm25
      const co   = r.sensor_readings?.co
      if (pm25 != null && co != null && Number(pm25) > 0 && Number(co) > 0) {
        const fuzzy = evaluateAirQuality(Number(pm25), Number(co))
        const key = `rt_${r.device_id}_${fuzzy.status}_${Math.floor(fuzzy.score / 10) * 10}`
        realtimeCacheKeys.push(key)
      }
    }
  }

  // Muat cache dari DB (regulasi dan waktu nyata) secara paralel
  try {
    const selectFields = 'result_id, ai_narrative, recommendations, protocols'
    const rtSelectFields = 'cache_key, ai_narrative, recommendations, protocols'

    let [{ data: regulatoryCaches, error: regErr }, { data: realtimeCaches, error: rtErr }] = await Promise.all([
      supabase
        .from('recommendation_cache')
        .select(selectFields)
        .not('result_id', 'is', null)
        .order('created_at', { ascending: false }),
      supabase
        .from('recommendation_cache')
        .select(rtSelectFields)
        .not('cache_key', 'is', null)
        .order('created_at', { ascending: false })
        .limit(25),
    ])

    // Fallback jika kolom protocols belum tersedia di skema DB
    if (regErr?.code === '42703' || rtErr?.code === '42703') {
      const fallbackRes = await Promise.all([
        supabase
          .from('recommendation_cache')
          .select('result_id, ai_narrative, recommendations')
          .not('result_id', 'is', null)
          .order('created_at', { ascending: false }),
        supabase
          .from('recommendation_cache')
          .select('cache_key, ai_narrative, recommendations')
          .not('cache_key', 'is', null)
          .order('created_at', { ascending: false })
          .limit(25),
      ])
      regulatoryCaches = fallbackRes[0].data as any
      realtimeCaches = fallbackRes[1].data as any
    }

    // Petakan cache regulasi berdasarkan result_id dan device_id
    if (regulatoryCaches) {
      for (const c of regulatoryCaches as any[]) {
        if (c.result_id && !initialAiData[c.result_id] && c.recommendations) {
          initialAiData[c.result_id] = {
            narrative: c.ai_narrative,
            recommendations: c.recommendations,
            protocols: c.protocols || null,
          }
        }
      }
      if (recentResults) {
        for (const r of recentResults) {
          if (r.device_id && initialAiData[r.id] && !initialAiData[r.device_id]) {
            initialAiData[r.device_id] = initialAiData[r.id]
          }
        }
      }
    }

    // Petakan cache waktu nyata berdasarkan cache_key dan ID perangkat
    if (realtimeCaches) {
      for (const c of realtimeCaches as any[]) {
        if (c.cache_key && !initialAiData[c.cache_key] && c.recommendations) {
          initialAiData[c.cache_key] = {
            narrative: c.ai_narrative,
            recommendations: c.recommendations,
            protocols: c.protocols || null,
          }
        }
        if (c.cache_key?.startsWith('rt_')) {
          const devId = c.cache_key.split('_')[1]
          if (devId && !initialAiData[devId] && c.recommendations) {
            initialAiData[devId] = {
              narrative: c.ai_narrative,
              recommendations: c.recommendations,
              protocols: c.protocols || null,
            }
          }
        }
      }
    }
  } catch (err) {
    console.error('[loadInitialAiData] Error tak terduga memuat cache rekomendasi:', err)
  }

  return initialAiData
}
