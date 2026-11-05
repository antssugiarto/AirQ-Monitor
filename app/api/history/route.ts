import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { evaluateAirQuality } from '@/lib/fuzzy'
import { SENSOR_PM25_MAX_THRESHOLD, SENSOR_CO_MAX_THRESHOLD } from '@/services/sensor'

export const revalidate = 0

const TIMEFRAME_MS: Record<string, number> = {
  '5s':  5  * 1000,
  '1m':  60 * 1000,
  '5m':  5  * 60 * 1000,
  '30m': 30 * 60 * 1000,
  '1h':  60 * 60 * 1000,
  '1d':  24 * 60 * 60 * 1000,
}

const TIMEFRAME_LIMITS: Record<string, number> = {
  '5s':  5000,
  '1m':  10000,
  '5m':  15000,
  '30m': 20000,
  '1h':  30000,
  '1d':  50000,
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const deviceId  = searchParams.get('deviceId')
  const timeframe = searchParams.get('timeframe') || '5s'
  const fromParam = searchParams.get('from')
  const toParam   = searchParams.get('to')

  if (!deviceId) {
    return NextResponse.json({ error: 'Missing deviceId' }, { status: 400 })
  }

  const intervalMs  = TIMEFRAME_MS[timeframe]    ?? TIMEFRAME_MS['5s']
  const limit       = TIMEFRAME_LIMITS[timeframe] ?? 5000
  const fromDatetime = fromParam ? new Date(fromParam).toISOString() : null
  const toDatetime   = toParam   ? new Date(toParam).toISOString()   : null
  const supabase    = createAdminClient()
  const CHUNK_SIZE  = 1000

  if (timeframe === '5s' || timeframe === '1m' || timeframe === '5m' || timeframe === '30m' || timeframe === '30s') {
    const sensorData: any[] = []
    let from = 0

    while (from < limit) {
      const currentChunk = Math.min(CHUNK_SIZE, limit - from)
      let query = supabase
        .from('sensor_readings')
        .select('*')
        .eq('device_id', deviceId)
        .order('created_at', { ascending: false })
        .range(from, from + currentChunk - 1)

      if (fromDatetime) query = query.gte('created_at', fromDatetime)
      if (toDatetime)   query = query.lte('created_at', toDatetime)

      const { data, error: sErr } = await query
      if (sErr) return NextResponse.json({ error: sErr.message }, { status: 500 })
      if (!data || data.length === 0) break

      sensorData.push(...data)
      if (data.length < currentChunk) break
      from += currentChunk
    }

    if (sensorData.length === 0) return NextResponse.json({ data: [] })

    // Sanitasi data: Singkirkan outlier ekstrem di atas batas wajar agar grafik riwayat tidak terdistorsi
    const cleanSensorData = sensorData.filter(row => {
      const p = Number(row.pm25) || 0
      const c = Number(row.co) || 0
      return p <= SENSOR_PM25_MAX_THRESHOLD && c <= SENSOR_CO_MAX_THRESHOLD
    })

    if (timeframe === '5s' || timeframe === '30s') {
      const withFuzzy = cleanSensorData.map(row => {
        const fuzzy = evaluateAirQuality(Number(row.pm25) || 0, Number(row.co) || 0)
        return { ...row, fuzzy_score: fuzzy.score, status: fuzzy.status, dominant_pollutant: fuzzy.dominantPollutant }
      })
      return NextResponse.json({ data: withFuzzy })
    }

    const grouped: Record<number, any> = {}
    for (const row of cleanSensorData) {
      const bucket = Math.floor(new Date(row.created_at).getTime() / intervalMs) * intervalMs
      if (!grouped[bucket]) {
        const fuzzy = evaluateAirQuality(Number(row.pm25) || 0, Number(row.co) || 0)
        grouped[bucket] = { ...row, fuzzy_score: fuzzy.score, status: fuzzy.status, dominant_pollutant: fuzzy.dominantPollutant }
      }
    }

    const aggregated = Object.values(grouped).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )
    return NextResponse.json({ data: aggregated })
  }

  const rawData: any[] = []
  let from = 0

  while (from < limit) {
    const currentChunk = Math.min(CHUNK_SIZE, limit - from)
    let query = supabase
      .from('air_quality_results')
      .select('*, sensor_readings(*)')
      .eq('device_id', deviceId)
      .order('created_at', { ascending: false })
      .range(from, from + currentChunk - 1)

    if (fromDatetime) query = query.gte('created_at', fromDatetime)
    if (toDatetime)   query = query.lte('created_at', toDatetime)

    const { data, error } = await query
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!data || data.length === 0) break

    rawData.push(...data)
    if (data.length < currentChunk) break
    from += currentChunk
  }

  if (rawData.length === 0) return NextResponse.json({ data: [] })

  const cleanRawData = rawData.filter(row => {
    const reading = (row as any).sensor_readings
    if (!reading) return true
    const p = Number(reading.pm25) || 0
    const c = Number(reading.co) || 0
    return p <= SENSOR_PM25_MAX_THRESHOLD && c <= SENSOR_CO_MAX_THRESHOLD
  })

  const grouped: Record<number, { created_at: string }> = {}
  for (const row of cleanRawData) {
    const bucket = Math.floor(new Date(row.created_at).getTime() / intervalMs) * intervalMs
    if (!grouped[bucket]) grouped[bucket] = row
  }

  const aggregatedData = Object.values(grouped).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )
  return NextResponse.json({ data: aggregatedData })
}
