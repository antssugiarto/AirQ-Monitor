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

    const queries: PromiseLike<any>[] = [
      supabase
        .from('recommendation_cache')
        .select(selectFields)
        .not('result_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('recommendation_cache')
        .select(rtSelectFields)
        .not('cache_key', 'is', null)
        .order('created_at', { ascending: false })
        .limit(50),
    ]

    if (realtimeCacheKeys.length > 0) {
      queries.push(
        supabase
          .from('recommendation_cache')
          .select(rtSelectFields)
          .in('cache_key', realtimeCacheKeys)
      )
    }

    const results = await Promise.all(queries)
    let regulatoryCaches = results[0].data as any[] | null
    let realtimeCaches   = results[1].data as any[] | null
    let specificCaches   = (results[2]?.data as any[] | null) || []

    // Fallback jika kolom protocols belum tersedia di skema DB
    if (results[0].error?.code === '42703' || results[1].error?.code === '42703') {
      const fallbackQueries: PromiseLike<any>[] = [
        supabase
          .from('recommendation_cache')
          .select('result_id, ai_narrative, recommendations')
          .not('result_id', 'is', null)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('recommendation_cache')
          .select('cache_key, ai_narrative, recommendations')
          .not('cache_key', 'is', null)
          .order('created_at', { ascending: false })
          .limit(50),
      ]
      if (realtimeCacheKeys.length > 0) {
        fallbackQueries.push(
          supabase
            .from('recommendation_cache')
            .select('cache_key, ai_narrative, recommendations')
            .in('cache_key', realtimeCacheKeys)
        )
      }
      const fallbackRes = await Promise.all(fallbackQueries)
      regulatoryCaches = fallbackRes[0].data as any[] | null
      realtimeCaches   = fallbackRes[1].data as any[] | null
      specificCaches   = (fallbackRes[2]?.data as any[] | null) || []
    }

    // Gabungkan specificCaches ke realtimeCaches
    const allRealtime = [...specificCaches, ...(realtimeCaches || [])]

    // 1. Petakan cache waktu nyata berdasarkan cache_key
    for (const c of allRealtime) {
      if (c.cache_key && !initialAiData[c.cache_key] && c.recommendations) {
        initialAiData[c.cache_key] = {
          narrative: c.ai_narrative,
          recommendations: c.recommendations,
          protocols: c.protocols || null,
        }
      }
    }

    // 2. Hubungkan deviceId dengan cache waktu nyata kondisi valid terakhirnya
    if (lastValidReadings) {
      for (const [deviceId, v] of Object.entries(lastValidReadings)) {
        const exactKey = `rt_${deviceId}_${v.status}_${Math.floor(v.fuzzyScore / 10) * 10}`
        if (initialAiData[exactKey]) {
          initialAiData[deviceId] = initialAiData[exactKey]
        } else {
          // Cari cache dengan status yang sama untuk perangkat ini (atau perangkat lain)
          const matched = allRealtime.find(c => 
            c.recommendations && (
              c.cache_key?.startsWith(`rt_${deviceId}_${v.status}_`) ||
              c.cache_key?.includes(`_${v.status}_`)
            )
          )
          if (matched) {
            const entry = {
              narrative: matched.ai_narrative,
              recommendations: matched.recommendations,
              protocols: matched.protocols || null,
            }
            initialAiData[exactKey] = entry
            initialAiData[deviceId] = entry
          }
        }
      }
    }

    // 3. Petakan cache regulasi berdasarkan result_id
    if (regulatoryCaches) {
      for (const c of regulatoryCaches) {
        if (c.result_id && !initialAiData[c.result_id] && c.recommendations) {
          initialAiData[c.result_id] = {
            narrative: c.ai_narrative,
            recommendations: c.recommendations,
            protocols: c.protocols || null,
          }
        }
      }

      // Sinkronkan pemetaan dua arah antara result_id dan device_id untuk setiap record recentResults
      if (recentResults) {
        for (const r of recentResults) {
          if (r.device_id && initialAiData[r.id] && !initialAiData[r.device_id] && r.status !== 'Mengumpulkan data') {
            initialAiData[r.device_id] = initialAiData[r.id]
          }
          if (r.id && r.device_id && initialAiData[r.device_id] && !initialAiData[r.id]) {
            initialAiData[r.id] = initialAiData[r.device_id]
          }
        }
      }
    }

    // 4. Pastikan setiap perangkat aktif / terdaftar memiliki entri rekomendasi AI awal
    if (recentResults) {
      for (const r of recentResults) {
        if (!initialAiData[r.device_id] && r.status && r.status !== 'Mengumpulkan data') {
          const matched = allRealtime.find(c =>
            c.recommendations && (
              c.cache_key?.startsWith(`rt_${r.device_id}_${r.status}_`) ||
              c.cache_key?.includes(`_${r.status}_`)
            )
          ) || (regulatoryCaches ? regulatoryCaches.find(c => c.recommendations) : null)

          if (matched) {
            const entry = {
              narrative: matched.ai_narrative,
              recommendations: matched.recommendations,
              protocols: matched.protocols || null,
            }
            initialAiData[r.device_id] = entry
            if (r.id) initialAiData[r.id] = entry
          }
        }
      }
    }
  } catch (err) {
    console.error('[loadInitialAiData] Error tak terduga memuat cache rekomendasi:', err)
  }

  return initialAiData
}
