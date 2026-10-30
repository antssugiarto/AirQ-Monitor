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
 * Menggabungkan cache Regulasi (by result_id/device_id) dan Waktu Nyata (by cache_key)
 * Satu kesatuan utuh: narrative (ringkasan), recommendations (per profil), dan protocols (protokol perlindungan).
 *
 * @param supabase - Admin Supabase client
 * @param recentResults - Hasil air_quality_results terbaru (sudah dimuat sebelumnya)
 */
export async function loadInitialAiData(
  supabase: SupabaseClient,
  recentResults: Array<{
    id: string
    device_id: string
    status: string
    sensor_readings?: { pm25?: number | null; co?: number | null } | null
  }> | null
): Promise<InitialAiData> {
  const initialAiData: InitialAiData = {}

  // --- Hitung cache_key Waktu Nyata per perangkat ---
  // Format: rt_{device_id}_{status}_{score_bucket_10}
  const realtimeCacheKeys: string[] = []
  if (recentResults) {
    const seenDevices = new Set<string>()
    for (const r of recentResults) {
      if (seenDevices.has(r.device_id)) continue
      seenDevices.add(r.device_id)
      const pm25 = r.sensor_readings?.pm25
      const co   = r.sensor_readings?.co
      if (pm25 != null && co != null) {
        const fuzzy = evaluateAirQuality(Number(pm25) || 0, Number(co) || 0)
        const key = `rt_${r.device_id}_${fuzzy.status}_${Math.floor(fuzzy.score / 10) * 10}`
        realtimeCacheKeys.push(key)
      }
    }
  }

  // --- Muat cache dari DB (Regulasi + Waktu Nyata) secara paralel ---
  try {
    let selectFields = 'result_id, ai_narrative, recommendations, protocols'
    let rtSelectFields = 'cache_key, ai_narrative, recommendations, protocols'

    let [{ data: regulatoryCaches, error: regErr }, { data: realtimeCaches, error: rtErr }] = await Promise.all([
      supabase
        .from('recommendation_cache')
        .select(selectFields)
        .not('result_id', 'is', null)
        .order('created_at', { ascending: false }),
      realtimeCacheKeys.length > 0
        ? supabase
            .from('recommendation_cache')
            .select(rtSelectFields)
            .in('cache_key', realtimeCacheKeys)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ])

    // Fallback query tanpa 'protocols' jika kolom belum dibuat di DB Supabase
    if (regErr?.code === '42703' || rtErr?.code === '42703') {
      const fallbackRes = await Promise.all([
        supabase
          .from('recommendation_cache')
          .select('result_id, ai_narrative, recommendations')
          .not('result_id', 'is', null)
          .order('created_at', { ascending: false }),
        realtimeCacheKeys.length > 0
          ? supabase
              .from('recommendation_cache')
              .select('cache_key, ai_narrative, recommendations')
              .in('cache_key', realtimeCacheKeys)
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [], error: null }),
      ])
      regulatoryCaches = fallbackRes[0].data as any
      realtimeCaches = fallbackRes[1].data as any
    }

    // --- Petakan cache Regulasi: by result_id dan device_id ---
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
      // Petakan juga ke device_id dari hasil sensor terbaru
      if (recentResults) {
        for (const r of recentResults) {
          if (r.device_id && initialAiData[r.id] && !initialAiData[r.device_id]) {
            initialAiData[r.device_id] = initialAiData[r.id]
          }
        }
      }
    }

    // --- Petakan cache Waktu Nyata: by cache_key (rt_...) ---
    if (realtimeCaches) {
      for (const c of realtimeCaches as any[]) {
        if (c.cache_key && !initialAiData[c.cache_key] && c.recommendations) {
          initialAiData[c.cache_key] = {
            narrative: c.ai_narrative,
            recommendations: c.recommendations,
            protocols: c.protocols || null,
          }
        }
      }
    }
  } catch (err) {
    console.error('[loadInitialAiData] Error tak terduga memuat cache rekomendasi:', err)
  }

  return initialAiData
}
