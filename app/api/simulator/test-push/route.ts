import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { evaluateAirQuality } from '@/lib/fuzzy'
import { insertSensorReading } from '@/repositories/sensor-readings'
import { insertAirQualityResult } from '@/repositories/air-quality'
import { broadcastSensorUpdate } from '@/services/realtime'
import { sendPublicPushNotification } from '@/services/push'
import { getAllPushSubscriptions } from '@/repositories/push-subscriptions'
import { AirQualityStatus } from '@/types'

// GET: Cek jumlah subscriber aktif yang siap menerima push notifikasi
export async function GET() {
  try {
    const subs = await getAllPushSubscriptions()
    return NextResponse.json({
      success: true,
      subscribersCount: subs.length,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message, subscribersCount: 0 }, { status: 500 })
  }
}

// POST: Uji coba instan Web Push Publik untuk berbagai skenario bahaya tanpa menunggu 1 jam
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { device_id, scenario = 'current_slider', pm25, co, force_send = true } = body

    if (!device_id) {
      return NextResponse.json({ error: 'Parameter device_id wajib diisi' }, { status: 400 })
    }

    const supabase = createAdminClient()

    // 1. Ambil info perangkat & lokasi
    const { data: device, error: devErr } = await supabase
      .from('devices')
      .select('id, name, location_id, locations(name)')
      .eq('id', device_id)
      .single()

    if (devErr || !device) {
      return NextResponse.json({ error: 'Perangkat tidak ditemukan' }, { status: 404 })
    }

    const locationName = (device.locations as { name?: string } | null)?.name ?? device.name

    // 2. Tentukan nilai PM2.5 & CO berdasarkan skenario pengujian
    let simPm25 = typeof pm25 === 'number' ? pm25 : 20
    let simCo   = typeof co === 'number'   ? co   : 2000
    let prevStatus: AirQualityStatus = 'Baik'

    if (scenario === 'danger') {
      simPm25 = 75.0   // Zona Tidak Sehat
      simCo   = 3500.0
      prevStatus = 'Baik'
    } else if (scenario === 'escalation') {
      simPm25 = 160.0  // Zona Sangat Tidak Sehat
      simCo   = 6000.0
      prevStatus = 'Tidak Sehat'
    } else if (scenario === 'recovery') {
      simPm25 = 12.0   // Pulih ke Baik
      simCo   = 1200.0
      prevStatus = 'Tidak Sehat'
    } else {
      // Ambil status sebelumnya dari database
      const { data: prevResult } = await supabase
        .from('air_quality_results')
        .select('status')
        .eq('device_id', device_id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (prevResult?.status) {
        prevStatus = prevResult.status as AirQualityStatus
      }
    }

    // 3. Evaluasi Skor Kualitas Udara dengan Fuzzy Logic
    const fuzzy = evaluateAirQuality(simPm25, simCo)
    const airQualityStatus = fuzzy.status as AirQualityStatus
    const fuzzyScore = fuzzy.score
    const dominantPollutant = fuzzy.dominantPollutant

    // 4. Simpan pembacaan sensor mentah dan hasil evaluasi skor
    const reading = await insertSensorReading({
      device_id,
      pm25: simPm25,
      co: simCo,
    })

    const result = await insertAirQualityResult({
      reading_id:         reading.id,
      device_id,
      fuzzy_score:        fuzzyScore,
      status:             airQualityStatus,
      dominant_pollutant: dominantPollutant,
    })

    const fullResult = {
      ...result,
      sensor_readings: reading,
    }

    // 5. Siarkan broadcast realtime ke halaman publik (beranda langsung bereaksi instan)
    await broadcastSensorUpdate({
      deviceId: device_id,
      reading,
      result: fullResult,
      isHourlyRecalculated: true,
      status: 'Aktif',
    }).catch(err => console.error('[test-push] Broadcast error:', err))

    // 7. Ambil daftar subscriber dan kirimkan Web Push Notification
    const subscriptions = await getAllPushSubscriptions()
    const subscribersCount = subscriptions.length

    if (subscribersCount > 0) {
      await sendPublicPushNotification({
        locationName,
        airQualityStatus,
        prevAirQualityStatus: prevStatus,
        fuzzyScore,
        pm25: simPm25,
        co: simCo,
        airQualityResultId: result.id,
        dominantPollutant,
        forceSend: Boolean(force_send),
      })
    }

    return NextResponse.json({
      success: true,
      subscribersCount,
      data: {
        device_id,
        locationName,
        status: airQualityStatus,
        prevStatus,
        fuzzyScore,
        pm25: simPm25,
        co: simCo,
        resultId: result.id,
      },
      message: subscribersCount > 0
        ? `Notifikasi push berhasil dikirimkan ke ${subscribersCount} browser subscriber.`
        : `Evaluasi mutu udara berhasil disimpan (${airQualityStatus}), namun belum ada browser yang berlangganan notifikasi push.`
    })
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Internal Server Error'
    console.error('API /api/simulator/test-push error:', error)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
