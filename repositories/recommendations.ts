import { createAdminClient } from '@/lib/supabase/admin'
import { RecommendationCache } from '@/types'
import { HEALTH_RISK_MAPPING } from '@/lib/constants/recommendations'

type InsertCacheParams = {
  result_id?: string       // Opsional — hanya untuk mode Regulasi (FK ke air_quality_results)
  cache_key?: string       // Opsional — untuk mode Waktu Nyata (rt_{deviceId}_{status}_{bucket})
  ai_narrative: string
  recommendations: Record<string, string[]>
  protocols?: Record<string, Array<{ title: string; desc: string }>>
  health_risk_level: string
}

/**
 * Mengambil cache rekomendasi berdasarkan ID hasil kualitas udara (result_id)
 */
export async function getRecommendationByResultId(
  resultId: string
): Promise<RecommendationCache | null> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('recommendation_cache')
    .select('*')
    .eq('result_id', resultId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    console.error('[repositories/recommendations] Error getRecommendationByResultId:', error)
    return null
  }
  return data as RecommendationCache | null
}

/**
 * Mengambil cache rekomendasi berdasarkan cache_key (digunakan untuk mode Waktu Nyata)
 */
export async function getRecommendationByCacheKey(
  cacheKey: string
): Promise<RecommendationCache | null> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('recommendation_cache')
    .select('*')
    .eq('cache_key', cacheKey)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    console.error('[repositories/recommendations] Error getRecommendationByCacheKey:', error)
    return null
  }
  return data as RecommendationCache | null
}

/**
 * Mencari cache rekomendasi yang sudah pernah dibuat untuk kondisi kualitas udara yang sama:
 * - Kategori status sama (Baik / Sedang / Tidak Sehat / Sangat Tidak Sehat / Berbahaya)
 * - Polutan dominan sama (jika tersedia)
 * - Memiliki narasi dan rekomendasi yang valid
 */
export async function findMatchingCache(
  status: string,
  dominantPollutant: string | null = null,
  score: number = 0
): Promise<RecommendationCache | null> {
  try {
    const supabase = createAdminClient()

    // 1. Coba cari dengan kriteria ketat: status sama + polutan dominan sama
    let query = supabase
      .from('recommendation_cache')
      .select('*, air_quality_results!inner(status, dominant_pollutant, fuzzy_score)')
      .eq('air_quality_results.status', status)
      .not('ai_narrative', 'is', null)
      .order('created_at', { ascending: false })
      .limit(5)

    if (dominantPollutant) {
      query = query.eq('air_quality_results.dominant_pollutant', dominantPollutant)
    }

    const { data, error } = await query

    const expectedRisk = HEALTH_RISK_MAPPING[status]

    if (!error && data && data.length > 0) {
      type CacheEntry = RecommendationCache & {
        air_quality_results?: {
          status?: string
          dominant_pollutant?: string | null
          fuzzy_score?: number
        } | null
      }

      const validCandidates = (data as unknown as CacheEntry[]).filter(
        item => !item.health_risk_level || !expectedRisk || item.health_risk_level === expectedRisk
      )

      if (validCandidates.length > 0) {
        const sorted = [...validCandidates].sort((a, b) => {
          const diffA = Math.abs((a.air_quality_results?.fuzzy_score ?? 0) - score)
          const diffB = Math.abs((b.air_quality_results?.fuzzy_score ?? 0) - score)
          return diffA - diffB
        })

        const best = sorted[0]
        return {
          id: best.id,
          result_id: best.result_id,
          ai_narrative: best.ai_narrative,
          recommendations: best.recommendations,
          protocols: best.protocols,
          health_risk_level: best.health_risk_level,
          created_at: best.created_at,
        }
      }
    }

    // 2. Fallback: jika dengan polutan dominan tidak ditemukan, cari berdasarkan status saja
    if (dominantPollutant) {
      const { data: fallbackData } = await supabase
        .from('recommendation_cache')
        .select('*, air_quality_results!inner(status, fuzzy_score)')
        .eq('air_quality_results.status', status)
        .not('ai_narrative', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (fallbackData && (!fallbackData.health_risk_level || !expectedRisk || fallbackData.health_risk_level === expectedRisk)) {
        return {
          id: fallbackData.id,
          result_id: fallbackData.result_id,
          ai_narrative: fallbackData.ai_narrative,
          recommendations: fallbackData.recommendations,
          protocols: fallbackData.protocols,
          health_risk_level: fallbackData.health_risk_level,
          created_at: fallbackData.created_at,
        }
      }
    }

    return null
  } catch (err) {
    console.error('[repositories/recommendations] Error findMatchingCache:', err)
    return null
  }
}

/**
 * Menyimpan narasi rekomendasi AI ke dalam tabel recommendation_cache.
 * Mendukung dua mode:
 * - Mode Regulasi: menyertakan result_id (FK ke air_quality_results)
 * - Mode Waktu Nyata: menyertakan cache_key tanpa result_id
 * Menyimpan satu kesatuan utuh: ai_narrative, recommendations, dan protocols
 */
export async function saveRecommendationCache(
  params: InsertCacheParams
): Promise<RecommendationCache> {
  const supabase = createAdminClient()
  const insertPayload: Record<string, unknown> = {
    result_id: params.result_id || null,
    cache_key: params.cache_key || null,
    ai_narrative: params.ai_narrative,
    recommendations: params.recommendations,
    health_risk_level: params.health_risk_level,
  }
  if (params.protocols) {
    insertPayload.protocols = params.protocols
  }

  let { data, error } = await supabase
    .from('recommendation_cache')
    .insert([insertPayload])
    .select()
    .single()

  // Fallback aman jika kolom protocols belum ditambahkan di Supabase
  if (error && params.protocols && (error.code === '42703' || error.message?.includes('protocols'))) {
    console.warn('[repositories/recommendations] Kolom protocols belum ada di DB, fallback insert tanpa protocols')
    delete insertPayload.protocols
    const fallbackRes = await supabase
      .from('recommendation_cache')
      .insert([insertPayload])
      .select()
      .single()
    data = fallbackRes.data
    error = fallbackRes.error
  }

  if (error) {
    console.error('[repositories/recommendations] Error saveRecommendationCache:', error)
    throw new Error(error.message)
  }

  return data as RecommendationCache
}

