import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { generateAiRecommendation, AiRecommendationInput } from '@/services/ai'

export const dynamic = 'force-dynamic'

/**
 * GET /api/ai-recommendation?deviceId=... atau ?resultId=...
 * Mengambil narasi dan rekomendasi mitigasi aktif untuk suatu perangkat atau hasil kualitas udara.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const deviceId = searchParams.get('deviceId')
    const resultId = searchParams.get('resultId')
    const statusParam = searchParams.get('status')
    const scoreParam = searchParams.get('score')
    const pm25Param = searchParams.get('pm25')
    const coParam = searchParams.get('co')
    const dominantParam = searchParams.get('dominant')

    if (!deviceId && !resultId && !statusParam) {
      return NextResponse.json(
        { error: 'Parameter deviceId, resultId, atau status wajib disertakan.' },
        { status: 400 }
      )
    }

    if (statusParam) {
      const score = Number(scoreParam) || 0
      const pm25 = Number(pm25Param) || 0
      const co = Number(coParam) || 0

      // Bentuk cache_key untuk mode Waktu Nyata agar hasil disimpan ke DB
      const cacheKey = deviceId
        ? `rt_${deviceId}_${statusParam}_${Math.floor(score / 10) * 10}`
        : undefined

      const recommendation = await generateAiRecommendation({
        status: statusParam,
        score,
        pm25,
        co,
        dominantPollutant: dominantParam || null,
        cacheKey,
      })

      return NextResponse.json({
        success: true,
        data: recommendation,
        meta: {
          deviceId: deviceId || null,
          status: statusParam,
          score,
          dominantPollutant: dominantParam || null,
        },
      })
    }

    const supabase = createAdminClient()
    let query = supabase
      .from('air_quality_results')
      .select('*, sensor_readings(pm25, co)')

    if (resultId) {
      query = query.eq('id', resultId)
    } else if (deviceId) {
      query = query.eq('device_id', deviceId).order('created_at', { ascending: false })
    }

    const { data: result, error } = await query.limit(1).maybeSingle()

    if (error || !result) {
      return NextResponse.json(
        { error: 'Data kualitas udara tidak ditemukan.' },
        { status: 404 }
      )
    }

    const pm25 = result.sensor_readings?.pm25 ?? 0
    const co   = result.sensor_readings?.co ?? 0

    const recommendation = await generateAiRecommendation({
      status: result.status,
      score: result.fuzzy_score,
      pm25,
      co,
      dominantPollutant: result.dominant_pollutant,
      resultId: result.id,
    })

    return NextResponse.json({
      success: true,
      data: recommendation,
      meta: {
        resultId: result.id,
        deviceId: result.device_id,
        status: result.status,
        score: result.fuzzy_score,
        dominantPollutant: result.dominant_pollutant,
      },
    })
  } catch (err: unknown) {
    console.error('[API /api/ai-recommendation GET] Error:', err)
    return NextResponse.json(
      { error: (err instanceof Error ? err.message : null) || 'Terjadi kesalahan server internal.' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/ai-recommendation
 * Memanggil atau menghasilkan rekomendasi mitigasi AI berdasarkan input langsung
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))

    // Jika diberikan resultId langsung
    if (body.resultId) {
      const supabase = createAdminClient()
      const { data: result, error } = await supabase
        .from('air_quality_results')
        .select('*, sensor_readings(pm25, co)')
        .eq('id', body.resultId)
        .single()

      if (!error && result) {
        const pm25 = result.sensor_readings?.pm25 ?? body.pm25 ?? 0
        const co   = result.sensor_readings?.co ?? body.co ?? 0

        const recommendation = await generateAiRecommendation({
          status: result.status,
          score: result.fuzzy_score,
          pm25,
          co,
          dominantPollutant: result.dominant_pollutant,
          resultId: result.id,
        })

        return NextResponse.json({
          success: true,
          data: recommendation,
        })
      }
    }

    // Jika input diberikan secara eksplisit
    const input: AiRecommendationInput = {
      status: body.status || 'Sedang',
      score: Number(body.score) || 0,
      pm25: Number(body.pm25) || 0,
      co: Number(body.co) || 0,
      dominantPollutant: body.dominantPollutant || null,
      resultId: body.resultId || undefined,
    }

    const recommendation = await generateAiRecommendation(input)

    return NextResponse.json({
      success: true,
      data: recommendation,
    })
  } catch (err: unknown) {
    console.error('[API /api/ai-recommendation POST] Error:', err)
    return NextResponse.json(
      { error: (err instanceof Error ? err.message : null) || 'Gagal menghasilkan rekomendasi AI.' },
      { status: 500 }
    )
  }
}
