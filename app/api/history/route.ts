import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { evaluateAirQuality } from '@/lib/fuzzy'
import { SENSOR_PM25_MAX_THRESHOLD, SENSOR_CO_MAX_THRESHOLD } from '@/services/sensor'

export const revalidate = 0

const TIMEFRAME_MS: Record<string, number> = {
  '5s':  5  * 1000,
  '30s': 30 * 1000,
  '1m':  60 * 1000,
  '5m':  5  * 60 * 1000,
  '30m': 30 * 60 * 1000,
  '1h':  60 * 60 * 1000,
  '1d':  24 * 60 * 60 * 1000,
}

// Alokasi kuota pembacaan sensor per timeframe agar grafik terisi proporsional
const CHUNK_CONFIG: Record<string, number> = {
  '1m':  2,  // ~2.000 data (~4 jam terakhir)
  '5m':  7,  // ~7.000 data (~15 jam terakhir)
  '30m': 18, // ~18.000 data (~40 jam terakhir)
}

const LIVE_TARGET_POINTS = 600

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

  // 1. Mode live waktu nyata (5s, 30s)
  if (timeframe === '5s' || timeframe === '30s') {
    let query = supabase
      .from('sensor_readings')
      .select('id, created_at, pm25, co')
      .eq('device_id', deviceId)
      .order('created_at', { ascending: false })
      .limit(LIVE_TARGET_POINTS)

    if (fromDatetime) query = query.gte('created_at', fromDatetime)
    if (toDatetime)   query = query.lte('created_at', toDatetime)

    const { data: sensorData, error: sErr } = await query
    if (sErr) return NextResponse.json({ error: sErr.message }, { status: 500 })
    if (!sensorData || sensorData.length === 0) return NextResponse.json({ data: [] })

    const cleanData = sensorData.filter(row => {
      const p = Number(row.pm25) || 0
      const c = Number(row.co) || 0
      return p <= SENSOR_PM25_MAX_THRESHOLD && c <= SENSOR_CO_MAX_THRESHOLD
    })

    const result = cleanData.map(row => {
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

    return NextResponse.json({ data: result })
  }

  // 2. Mode agregasi resolusi menit (1m, 5m, 30m)
  if (timeframe === '1m' || timeframe === '5m' || timeframe === '30m') {
    let chunkCount = CHUNK_CONFIG[timeframe] || 2
    if (fromDatetime) {
      const startMs = new Date(fromDatetime).getTime()
      const endMs   = toDatetime ? new Date(toDatetime).getTime() : Date.now()
      const spanHours = Math.max(1, (endMs - startMs) / (3600 * 1000))
      const estimatedRows = Math.ceil((spanHours * 3600) / 8)
      chunkCount = Math.min(25, Math.max(1, Math.ceil(estimatedRows / 1000)))
    }

    const promises = Array.from({ length: chunkCount }, (_, i) => {
      let q = supabase
        .from('sensor_readings')
        .select('id, created_at, pm25, co')
        .eq('device_id', deviceId)
        .order('created_at', { ascending: false })
        .range(i * 1000, (i + 1) * 1000 - 1)

      if (fromDatetime) q = q.gte('created_at', fromDatetime)
      if (toDatetime)   q = q.lte('created_at', toDatetime)
      return q
    })

    const chunkResults = await Promise.all(promises)
    const allRows = chunkResults.flatMap(r => r.data || [])

    if (allRows.length === 0) return NextResponse.json({ data: [] })

    const cleanRows = allRows.filter(row => {
      const p = Number(row.pm25) || 0
      const c = Number(row.co) || 0
      return p <= SENSOR_PM25_MAX_THRESHOLD && c <= SENSOR_CO_MAX_THRESHOLD
    })

    // Rata-rata konsentrasi polutan per bucket waktu
    const buckets: Record<number, { count: number; sumPm: number; sumCo: number; latestTime: string; id: string }> = {}
    for (const r of cleanRows) {
      const bucket = Math.floor(new Date(r.created_at).getTime() / intervalMs) * intervalMs
      if (!buckets[bucket]) {
        buckets[bucket] = { count: 0, sumPm: 0, sumCo: 0, latestTime: r.created_at, id: r.id }
      }
      buckets[bucket].count++
      buckets[bucket].sumPm += Number(r.pm25) || 0
      buckets[bucket].sumCo += Number(r.co) || 0
    }

    const aggregated = Object.values(buckets).map((b) => {
      const avgPm = Number((b.sumPm / b.count).toFixed(2))
      const avgCo = Number((b.sumCo / b.count).toFixed(2))
      const fuzzy = evaluateAirQuality(avgPm, avgCo)
      return {
        id: b.id,
        created_at: b.latestTime,
        pm25: avgPm,
        co: avgCo,
        fuzzy_score: fuzzy.score,
        status: fuzzy.status,
        dominant_pollutant: fuzzy.dominantPollutant,
      }
    }).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())

    return NextResponse.json({ data: aggregated })
  }

  // 3. Mode jam/hari regulasi (1h, 1d)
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

  const aggregatedData = Object.values(grouped)
  if (aggregatedData.length > 0) {
    const timestamps = aggregatedData.map(d => new Date(d.created_at).getTime())
    const minWindowIso = new Date(Math.min(...timestamps) - 24 * 60 * 60 * 1000).toISOString()
    const maxWindowIso = new Date(Math.max(...timestamps)).toISOString()

    // Ambil pembacaan sensor valid dalam rentang [min - 24 jam, max] untuk hitung rata-rata 24 jam
    const srRows: Array<{ created_at: string; pm25: number; co: number }> = []
    const CHUNK = 1000
    let offset = 0
    while (true) {
      const batchPromises = Array.from({ length: 6 }, (_, i) =>
        supabase
          .from('sensor_readings')
          .select('created_at, pm25, co')
          .eq('device_id', deviceId)
          .gte('created_at', minWindowIso)
          .lte('created_at', maxWindowIso)
          .gt('pm25', 0)
          .lte('pm25', SENSOR_PM25_MAX_THRESHOLD)
          .gt('co', 0)
          .lte('co', SENSOR_CO_MAX_THRESHOLD)
          .order('created_at', { ascending: true })
          .range(offset + i * CHUNK, offset + (i + 1) * CHUNK - 1)
      )
      const batchRes = await Promise.all(batchPromises)
      let done = false
      for (const res of batchRes) {
        if (res.error || !res.data || res.data.length === 0) {
          done = true
          break
        }
        srRows.push(...res.data)
        if (res.data.length < CHUNK) {
          done = true
          break
        }
      }
      if (done) break
      offset += 6 * CHUNK
    }

    if (srRows.length > 0) {
      const parsedSr = srRows.map(r => ({
        t: new Date(r.created_at).getTime(),
        pm25: Number(r.pm25) || 0,
        co: Number(r.co) || 0,
      }))

      const ascTargets = [...aggregatedData].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      )

      let left = 0
      let right = 0
      let sumPm = 0
      let sumCo = 0
      let count = 0

      for (const item of ascTargets) {
        const endMs = new Date(item.created_at).getTime()
        const startMs = endMs - 24 * 60 * 60 * 1000

        while (right < parsedSr.length && parsedSr[right].t <= endMs) {
          sumPm += parsedSr[right].pm25
          sumCo += parsedSr[right].co
          count++
          right++
        }
        while (left < right && parsedSr[left].t < startMs) {
          sumPm -= parsedSr[left].pm25
          sumCo -= parsedSr[left].co
          count--
          left++
        }

        if (count > 0) {
          item.pm25 = Number((sumPm / count).toFixed(1))
          item.co = Number((sumCo / count).toFixed(1))
        }
      }
    }
  }

  aggregatedData.sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )
  return NextResponse.json({ data: aggregatedData })
}
