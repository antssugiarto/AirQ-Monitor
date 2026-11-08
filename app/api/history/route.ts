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

const TARGET_POINTS = 350

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const deviceId  = searchParams.get('deviceId')
  const timeframe = searchParams.get('timeframe') || '5s'
  const fromParam = searchParams.get('from')
  const toParam   = searchParams.get('to')

  if (!deviceId) {
    return NextResponse.json({ error: 'Missing deviceId' }, { status: 400 })
  }

  const intervalMs   = TIMEFRAME_MS[timeframe] ?? TIMEFRAME_MS['5s']
  const fromDatetime = fromParam ? new Date(fromParam).toISOString() : null
  const toDatetime   = toParam   ? new Date(toParam).toISOString()   : null
  const supabase     = createAdminClient()

  // Pembacaan sensor resolusi tinggi (5s, 1m, 5m, 30m)
  if (timeframe === '5s' || timeframe === '1m' || timeframe === '5m' || timeframe === '30m' || timeframe === '30s') {
    const isDirectLive = timeframe === '5s' || timeframe === '30s'
    const fetchLimit = isDirectLive ? TARGET_POINTS : 1500

    let query = supabase
      .from('sensor_readings')
      .select('id, created_at, pm25, co')
      .eq('device_id', deviceId)
      .order('created_at', { ascending: false })
      .limit(fetchLimit)

    if (fromDatetime) query = query.gte('created_at', fromDatetime)
    if (toDatetime)   query = query.lte('created_at', toDatetime)

    const { data: sensorData, error: sErr } = await query
    if (sErr) return NextResponse.json({ error: sErr.message }, { status: 500 })
    if (!sensorData || sensorData.length === 0) return NextResponse.json({ data: [] })

    const cleanSensorData = sensorData.filter(row => {
      const p = Number(row.pm25) || 0
      const c = Number(row.co) || 0
      return p <= SENSOR_PM25_MAX_THRESHOLD && c <= SENSOR_CO_MAX_THRESHOLD
    })

    if (isDirectLive) {
      let sampled = cleanSensorData
      if (cleanSensorData.length > TARGET_POINTS) {
        const step = Math.ceil(cleanSensorData.length / TARGET_POINTS)
        sampled = cleanSensorData.filter((_, idx) => idx % step === 0)
      }

      const withFuzzy = sampled.map(row => {
        const fuzzy = evaluateAirQuality(Number(row.pm25) || 0, Number(row.co) || 0)
        return {
          id: row.id,
          created_at: row.created_at,
          pm25: row.pm25,
          co: row.co,
          fuzzy_score: fuzzy.score,
          status: fuzzy.status,
          dominant_pollutant: fuzzy.dominantPollutant,
        }
      })
      return NextResponse.json({ data: withFuzzy })
    }

    // Pengelompokan per ember waktu (bucket) untuk 1m, 5m, 30m
    const grouped: Record<number, any> = {}
    for (const row of cleanSensorData) {
      const bucket = Math.floor(new Date(row.created_at).getTime() / intervalMs) * intervalMs
      if (!grouped[bucket]) {
        const fuzzy = evaluateAirQuality(Number(row.pm25) || 0, Number(row.co) || 0)
        grouped[bucket] = {
          id: row.id,
          created_at: row.created_at,
          pm25: row.pm25,
          co: row.co,
          fuzzy_score: fuzzy.score,
          status: fuzzy.status,
          dominant_pollutant: fuzzy.dominantPollutant,
        }
      }
    }

    const aggregated = Object.values(grouped).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )
    return NextResponse.json({ data: aggregated })
  }

  // Mode jam/hari regulasi (1h, 1d)
  let query = supabase
    .from('air_quality_results')
    .select('id, created_at, fuzzy_score, status, dominant_pollutant, sensor_readings(pm25, co)')
    .eq('device_id', deviceId)
    .order('created_at', { ascending: false })
    .limit(1000)

  if (fromDatetime) query = query.gte('created_at', fromDatetime)
  if (toDatetime)   query = query.lte('created_at', toDatetime)

  const { data: rawData, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!rawData || rawData.length === 0) return NextResponse.json({ data: [] })

  const cleanRawData = rawData.filter(row => {
    const reading = (row as any).sensor_readings
    if (!reading) return true
    const p = Number(reading.pm25) || 0
    const c = Number(reading.co) || 0
    return p <= SENSOR_PM25_MAX_THRESHOLD && c <= SENSOR_CO_MAX_THRESHOLD
  })

  const grouped: Record<number, any> = {}
  for (const row of cleanRawData) {
    const bucket = Math.floor(new Date(row.created_at).getTime() / intervalMs) * intervalMs
    if (!grouped[bucket]) {
      const reading = (row as any).sensor_readings
      grouped[bucket] = {
        id: row.id,
        created_at: row.created_at,
        fuzzy_score: row.fuzzy_score,
        status: row.status,
        dominant_pollutant: row.dominant_pollutant,
        pm25: reading?.pm25,
        co: reading?.co,
      }
    }
  }

  const aggregatedData = Object.values(grouped).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )
  return NextResponse.json({ data: aggregatedData })
}
