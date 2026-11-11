import { SupabaseClient } from '@supabase/supabase-js'
import { evaluateAirQuality } from '@/lib/fuzzy'
import { AdaptiveProtocolItem, HEALTH_RISK_MAPPING } from '@/lib/constants/recommendations'

export type InitialAiData = Record<
  string,
  {
    narrative: string
    recommendations: Record<string, string[]>
    protocols?: Record<string, AdaptiveProtocolItem[]> | null
    status?: string
  }
>

interface CacheRow {
  result_id?: string | null
  cache_key?: string | null
  ai_narrative: string
  recommendations: Record<string, string[]> | null
  protocols?: Record<string, AdaptiveProtocolItem[]> | null
  health_risk_level?: string | null
}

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
    const selectFields = 'result_id, ai_narrative, recommendations, protocols, health_risk_level'
    const rtSelectFields = 'cache_key, ai_narrative, recommendations, protocols, health_risk_level'

    const regQuery = supabase
      .from('recommendation_cache')
      .select(selectFields)
      .not('result_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(50)

    const rtQuery = supabase
      .from('recommendation_cache')
      .select(rtSelectFields)
      .not('cache_key', 'is', null)
      .order('created_at', { ascending: false })
      .limit(50)

    const specQuery = realtimeCacheKeys.length > 0
      ? supabase
          .from('recommendation_cache')
          .select(rtSelectFields)
          .in('cache_key', realtimeCacheKeys)
      : Promise.resolve({ data: null, error: null })

    const [regRes, rtRes, specRes] = await Promise.all([regQuery, rtQuery, specQuery])
    let regulatoryCaches = regRes.data as CacheRow[] | null
    let realtimeCaches   = rtRes.data as CacheRow[] | null
    let specificCaches   = (specRes.data as CacheRow[] | null) || []

    // Fallback jika kolom protocols belum tersedia di skema DB
    if (regRes.error?.code === '42703' || rtRes.error?.code === '42703') {
      const fbRegQuery = supabase
        .from('recommendation_cache')
        .select('result_id, ai_narrative, recommendations, health_risk_level')
        .not('result_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(50)

      const fbRtQuery = supabase
        .from('recommendation_cache')
        .select('cache_key, ai_narrative, recommendations, health_risk_level')
        .not('cache_key', 'is', null)
        .order('created_at', { ascending: false })
        .limit(50)

      const fbSpecQuery = realtimeCacheKeys.length > 0
        ? supabase
            .from('recommendation_cache')
            .select('cache_key, ai_narrative, recommendations, health_risk_level')
            .in('cache_key', realtimeCacheKeys)
        : Promise.resolve({ data: null, error: null })

      const [fbReg, fbRt, fbSpec] = await Promise.all([fbRegQuery, fbRtQuery, fbSpecQuery])
      regulatoryCaches = fbReg.data as CacheRow[] | null
      realtimeCaches   = fbRt.data as CacheRow[] | null
      specificCaches   = (fbSpec.data as CacheRow[] | null) || []
    }

    // Gabungkan specificCaches ke realtimeCaches
    const allRealtime = [...specificCaches, ...(realtimeCaches || [])]

    // 1. Petakan cache waktu nyata berdasarkan cache_key
    for (const c of allRealtime) {
      if (c.cache_key && !initialAiData[c.cache_key] && c.recommendations) {
        const parts = c.cache_key.split('_')
        const inferredStatus = parts.length >= 3 ? parts[2] : undefined
        const expectedRisk = inferredStatus ? HEALTH_RISK_MAPPING[inferredStatus] : null
        if (c.health_risk_level && expectedRisk && c.health_risk_level !== expectedRisk) {
          continue
        }
        initialAiData[c.cache_key] = {
          narrative: c.ai_narrative,
          recommendations: c.recommendations,
          protocols: c.protocols || null,
          status: inferredStatus,
        }
      }
    }

    // 2. Hubungkan cache waktu nyata kondisi valid terakhir per perangkat
    if (lastValidReadings) {
      for (const [deviceId, v] of Object.entries(lastValidReadings)) {
        const exactKey = `rt_${deviceId}_${v.status}_${Math.floor(v.fuzzyScore / 10) * 10}`
        const statusKey = `rt_${deviceId}_${v.status}`
        if (initialAiData[exactKey]) {
          initialAiData[statusKey] = initialAiData[exactKey]
        } else {
          const expectedRisk = HEALTH_RISK_MAPPING[v.status]
          const matched = allRealtime.find((c): c is CacheRow & { recommendations: Record<string, string[]> } => 
            Boolean(c.recommendations) &&
            (!c.health_risk_level || !expectedRisk || c.health_risk_level === expectedRisk) &&
            Boolean(
              c.cache_key?.startsWith(`rt_${deviceId}_${v.status}_`) ||
              c.cache_key?.includes(`_${v.status}_`)
            )
          )
          if (matched) {
            const entry = {
              narrative: matched.ai_narrative,
              recommendations: matched.recommendations,
              protocols: matched.protocols || null,
              status: v.status,
            }
            initialAiData[exactKey] = entry
            initialAiData[statusKey] = entry
          }
        }
      }
    }

    // 3. Petakan cache regulasi berdasarkan result_id (dengan validasi level risiko)
    if (regulatoryCaches) {
      for (const c of regulatoryCaches) {
        if (c.result_id && !initialAiData[c.result_id] && c.recommendations) {
          const matchedResult = recentResults?.find(r => r.id === c.result_id)
          const expectedRisk = matchedResult?.status ? HEALTH_RISK_MAPPING[matchedResult.status] : null
          if (c.health_risk_level && expectedRisk && c.health_risk_level !== expectedRisk) {
            continue
          }
          const entry = {
            narrative: c.ai_narrative,
            recommendations: c.recommendations,
            protocols: c.protocols || null,
            status: matchedResult?.status,
          }
          initialAiData[c.result_id] = entry
          if (matchedResult) {
            initialAiData[`reg_${matchedResult.device_id}_${matchedResult.status}`] = entry
            initialAiData[`reg_${matchedResult.id}_${matchedResult.status}`] = entry
          }
        }
      }
    }

    // 4. Pastikan setiap perangkat regulasi memiliki data awal sesuai statusnya
    if (recentResults) {
      for (const r of recentResults) {
        const regStatusKey = `reg_${r.device_id}_${r.status}`
        if (!initialAiData[r.id] && !initialAiData[regStatusKey] && r.status && r.status !== 'Mengumpulkan data') {
          const expectedRisk = HEALTH_RISK_MAPPING[r.status]
          const matched = regulatoryCaches?.find((c): c is CacheRow & { recommendations: Record<string, string[]> } =>
            Boolean(c.recommendations) && (!c.health_risk_level || !expectedRisk || c.health_risk_level === expectedRisk)
          ) || allRealtime.find((c): c is CacheRow & { recommendations: Record<string, string[]> } =>
            Boolean(c.recommendations) && Boolean(c.cache_key?.includes(`_${r.status}_`))
          )

          if (matched) {
            const entry = {
              narrative: matched.ai_narrative,
              recommendations: matched.recommendations,
              protocols: matched.protocols || null,
              status: r.status,
            }
            initialAiData[r.id] = entry
            initialAiData[regStatusKey] = entry
          }
        }
      }
    }
  } catch (err) {
    console.error('[loadInitialAiData] Error tak terduga memuat cache rekomendasi:', err)
  }

  return initialAiData
}
