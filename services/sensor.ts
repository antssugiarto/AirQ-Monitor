import { evaluateAirQuality } from '@/lib/fuzzy'
import { calculateMasterISPU } from '@/lib/ispu/formula'
import {
  AirQualityStatus,
  DeviceStatus,
  TwentyFourHourAverage,
  SensorReading,
  AirQualityResult,
} from '@/types'
import { createAdminClient } from '@/lib/supabase/admin'
import { getDeviceById } from '@/repositories/devices'
import { insertSensorReading } from '@/repositories/sensor-readings'
import { insertAirQualityResult } from '@/repositories/air-quality'
import { sendAdminNotification } from '@/services/notification'
import { sendPublicPushNotification, shouldSendPublicPush } from '@/services/push'
import { broadcastSensorUpdate } from '@/services/realtime'
import { DEVICE_OFFLINE_THRESHOLD_MS } from '@/lib/utils/deviceStatus'

const OFFLINE_THRESHOLD_MS = DEVICE_OFFLINE_THRESHOLD_MS
const SENSOR_DEAD_THRESHOLD = 0
export const SENSOR_PM25_MAX_THRESHOLD = 2000
export const SENSOR_CO_MAX_THRESHOLD = 200000

const lastRealtimeStatusMap = new Map<string, AirQualityStatus>()
const lastRealtimePushRecord = new Map<string, { status: AirQualityStatus; timestamp: number }>()

interface SensorInput {
  device_id: string
  pm25: number
  co: number
  force_recalculate?: boolean
  ignore_24h_constraint?: boolean
}

async function getAdminContact(): Promise<{ email: string; telegramChatId: string | null }> {
  const supabase = createAdminClient()
  const { data } = await supabase
    .from('users')
    .select('email, telegram_chat_id')
    .limit(1)
    .single()

  return {
    email:          data?.email          ?? '',
    telegramChatId: data?.telegram_chat_id ?? null,
  }
}

function computeDeviceStatus(pm25: number, co: number): {
  status: DeviceStatus
  pm25Status: 'Aktif' | 'Bermasalah'
  coStatus:   'Aktif' | 'Bermasalah'
  message: string
} {
  const pm25Abnormal = pm25 <= SENSOR_DEAD_THRESHOLD || pm25 > SENSOR_PM25_MAX_THRESHOLD || isNaN(pm25)
  const coAbnormal   = co   <= SENSOR_DEAD_THRESHOLD || co   > SENSOR_CO_MAX_THRESHOLD   || isNaN(co)

  if (pm25Abnormal || coAbnormal) {
    let msg = 'Sensor perangkat bermasalah atau tidak merespons.'
    if (pm25 > SENSOR_PM25_MAX_THRESHOLD || co > SENSOR_CO_MAX_THRESHOLD) {
      msg = 'Pembacaan sensor melampaui batas wajar (anomali) dan ditolak oleh sistem pengamanan.'
    }
    return {
      status:     'Bermasalah',
      pm25Status: pm25Abnormal ? 'Bermasalah' : 'Aktif',
      coStatus:   coAbnormal   ? 'Bermasalah' : 'Aktif',
      message:    msg,
    }
  }

  return {
    status:     'Aktif',
    pm25Status: 'Aktif',
    coStatus:   'Aktif',
    message:    'Perangkat aktif. Semua sensor berfungsi normal.',
  }
}

/**
 * Mengambil rata-rata pembacaan konsentrasi PM2.5 dan CO dalam 24 jam terakhir.
 * Sesuai Permen LHK No. 14 Tahun 2020 Pasal 6 ayat (1):
 * Perhitungan ISPU dilakukan dari data pemantauan 24 jam secara terus-menerus.
 */
async function getTwentyFourHourAverageReadings(
  deviceId: string,
  fallbackPm25: number,
  fallbackCo: number
): Promise<{ 
  avgPm25: number; 
  avgCo: number; 
  sampleCount: number;
  is24HourComplete: boolean;
  timeSpanHours: number;
}> {
  try {
    const supabase = createAdminClient()
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

    const [firstRes, lastRes] = await Promise.all([
      supabase
        .from('sensor_readings')
        .select('created_at')
        .eq('device_id', deviceId)
        .gte('created_at', twentyFourHoursAgo)
        .gt('pm25', SENSOR_DEAD_THRESHOLD)
        .lte('pm25', SENSOR_PM25_MAX_THRESHOLD)
        .gt('co', SENSOR_DEAD_THRESHOLD)
        .lte('co', SENSOR_CO_MAX_THRESHOLD)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('sensor_readings')
        .select('created_at')
        .eq('device_id', deviceId)
        .gte('created_at', twentyFourHoursAgo)
        .gt('pm25', SENSOR_DEAD_THRESHOLD)
        .lte('pm25', SENSOR_PM25_MAX_THRESHOLD)
        .gt('co', SENSOR_DEAD_THRESHOLD)
        .lte('co', SENSOR_CO_MAX_THRESHOLD)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])

    if (!firstRes.data || !lastRes.data) {
      return {
        avgPm25: Number(fallbackPm25.toFixed(1)),
        avgCo: Number(fallbackCo.toFixed(1)),
        sampleCount: 1,
        is24HourComplete: false,
        timeSpanHours: 0,
      }
    }

    const earliest = new Date(firstRes.data.created_at).getTime()
    const latest   = new Date(lastRes.data.created_at).getTime()
    const timeSpanHours = Number(((latest - earliest) / (60 * 60 * 1000)).toFixed(1))

    let sumPm25 = 0
    let sumCo = 0
    let count = 0
    let from = 0
    const CHUNK_SIZE = 1000

    while (true) {
      const { data: chunk, error: chunkErr } = await supabase
        .from('sensor_readings')
        .select('pm25, co')
        .eq('device_id', deviceId)
        .gte('created_at', twentyFourHoursAgo)
        .gt('pm25', SENSOR_DEAD_THRESHOLD)
        .lte('pm25', SENSOR_PM25_MAX_THRESHOLD)
        .gt('co', SENSOR_DEAD_THRESHOLD)
        .lte('co', SENSOR_CO_MAX_THRESHOLD)
        .range(from, from + CHUNK_SIZE - 1)

      if (chunkErr || !chunk || chunk.length === 0) break

      for (const r of chunk) {
        sumPm25 += Number(r.pm25) || 0
        sumCo   += Number(r.co) || 0
        count++
      }

      if (chunk.length < CHUNK_SIZE) break
      from += CHUNK_SIZE
    }

    if (count === 0) {
      return {
        avgPm25: Number(fallbackPm25.toFixed(1)),
        avgCo: Number(fallbackCo.toFixed(1)),
        sampleCount: 1,
        is24HourComplete: false,
        timeSpanHours: 0,
      }
    }

    const avgPm25 = Number((sumPm25 / count).toFixed(1))
    const avgCo   = Number((sumCo / count).toFixed(1))
    const is24HourComplete = timeSpanHours >= 23.5 && count >= 10

    return {
      avgPm25,
      avgCo,
      sampleCount: count,
      is24HourComplete,
      timeSpanHours,
    }
  } catch (err) {
    console.error('[sensor] Gagal menghitung rata-rata 24 jam sensor, menggunakan nilai terkini:', err)
    return {
      avgPm25: Number(fallbackPm25.toFixed(1)),
      avgCo: Number(fallbackCo.toFixed(1)),
      sampleCount: 1,
      is24HourComplete: false,
      timeSpanHours: 0,
    }
  }
}

// Handler utama alur data sensor dan status perangkat

export async function setDeviceOffline(deviceId: string, forceNotify = false) {
  const device = await getDeviceById(deviceId)
  if (!device) throw new Error('Device not found')

  const wasAlreadyOffline = !device.is_active
  if (wasAlreadyOffline && !forceNotify) {
    return { device, status: 'Nonaktif' as DeviceStatus, statusChanged: false }
  }

  const supabase = createAdminClient()
  await supabase.from('devices').update({
    is_active: false,
    sensor_pm25_status: null,
    sensor_co_status: null,
  }).eq('id', deviceId)

  device.is_active = false
  device.sensor_pm25_status = null
  device.sensor_co_status = null

  // Broadcast status Nonaktif ke semua client yang sedang membuka aplikasi
  broadcastSensorUpdate({
    deviceId: device.id,
    reading: null,
    result: null,
    realtimeResult: null,
    isHourlyRecalculated: false,
    status: 'Nonaktif',
    twentyFourHourAverage: null,
  }).catch(err => console.error('[realtime] Broadcast offline error:', err))

  const shouldNotify = forceNotify || !wasAlreadyOffline

  if (shouldNotify) {
    const lastSeenTime = device.last_seen_at ? new Date(device.last_seen_at).getTime() : 0
    const offlineDurationMs = Date.now() - lastSeenTime
    if (offlineDurationMs > 5 * 60 * 1000 && !forceNotify) {
      return { device, status: 'Nonaktif' as DeviceStatus, statusChanged: false }
    }

    const { email, telegramChatId } = await getAdminContact().catch(() => ({ email: '', telegramChatId: null }))
    await sendAdminNotification({
      deviceId: device.id,
      deviceName: device.name,
      status: 'Nonaktif',
      message: 'Perangkat nonaktif atau tidak mengirimkan data.',
      recipientEmail: email,
      telegramChatId,
    }).catch(err => console.error('[sensor] Gagal kirim notif offline:', err))
  }

  return { device, status: 'Nonaktif' as DeviceStatus, statusChanged: shouldNotify }
}

export async function processSensorData(params: SensorInput) {
  const device = await getDeviceById(params.device_id)
  if (!device) throw new Error('Device not found')

  const wasInactive = !device.is_active
  const wasOffline = wasInactive || !device.last_seen_at

  const { status, pm25Status, coStatus, message } = computeDeviceStatus(params.pm25, params.co)

  const prevPm25Status = device.sensor_pm25_status ?? 'Aktif'
  const prevCoStatus   = device.sensor_co_status   ?? 'Aktif'
  const prevStatus: DeviceStatus =
    wasOffline                                                         ? 'Nonaktif' :
    (prevPm25Status === 'Bermasalah' || prevCoStatus === 'Bermasalah') ? 'Bermasalah' :
    'Aktif'

  const statusChanged = prevStatus !== status
  const nowIso = new Date().toISOString()
  const supabase = createAdminClient()

  await supabase
    .from('devices')
    .update({
      is_active: true,
      last_seen_at: nowIso,
      sensor_pm25_status: pm25Status,
      sensor_co_status: coStatus,
    })
    .eq('id', device.id)

  device.is_active = true
  device.last_seen_at = nowIso
  device.sensor_pm25_status = pm25Status
  device.sensor_co_status = coStatus

  // Broadcast realtime ke klien
  const instantRealtimeFuzzy = evaluateAirQuality(params.pm25, params.co)
  const instantRealtimeResult = {
    fuzzy_score:        instantRealtimeFuzzy.score,
    status:             instantRealtimeFuzzy.status as AirQualityStatus,
    dominant_pollutant: instantRealtimeFuzzy.dominantPollutant,
  }

  await broadcastSensorUpdate({
    deviceId: device.id,
    reading: {
      id: `live-${Date.now()}`,
      device_id: device.id,
      pm25: params.pm25,
      co: params.co,
      created_at: nowIso,
    },
    result: null,
    realtimeResult: instantRealtimeResult,
    isHourlyRecalculated: false,
    status,
    twentyFourHourAverage: null,
  }).catch(err => console.error('[sensor] Early broadcast error:', err))

  if (statusChanged) {
    const notifMessage = status === 'Aktif'
      ? 'Perangkat aktif. Semua sensor berfungsi normal.'
      : message

    const { email, telegramChatId } = await getAdminContact().catch(() => ({ email: '', telegramChatId: null }))
    await sendAdminNotification({
      deviceId:       device.id,
      deviceName:     device.name,
      status,
      message:        notifMessage,
      recipientEmail: email,
      telegramChatId,
    }).catch(err => console.error('[sensor] Gagal kirim notif admin:', err))
  }

  // Gunakan data valid terakhir jika sensor bermasalah
  if (status === 'Bermasalah') {
    const { data: latestRegulatoryResult } = await supabase
      .from('air_quality_results')
      .select('*, sensor_readings(*)')
      .eq('device_id', device.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    let lastNormalReading: SensorReading | null = (latestRegulatoryResult?.sensor_readings as SensorReading) ?? null
    if (!lastNormalReading || lastNormalReading.pm25 <= SENSOR_DEAD_THRESHOLD || lastNormalReading.co <= SENSOR_DEAD_THRESHOLD) {
      const { data: readingRow } = await supabase
        .from('sensor_readings')
        .select('*')
        .eq('device_id', device.id)
        .gt('pm25', SENSOR_DEAD_THRESHOLD)
        .lte('pm25', SENSOR_PM25_MAX_THRESHOLD)
        .gt('co', SENSOR_DEAD_THRESHOLD)
        .lte('co', SENSOR_CO_MAX_THRESHOLD)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      lastNormalReading = readingRow ?? null
    }

    // Evaluasi fuzzy waktu nyata berdasarkan pembacaan normal terakhir
    let realtimeResult = null
    if (lastNormalReading) {
      const evaluated = evaluateAirQuality(Number(lastNormalReading.pm25) || 0, Number(lastNormalReading.co) || 0)
      realtimeResult = {
        fuzzy_score:        evaluated.score,
        status:             evaluated.status as AirQualityStatus,
        dominant_pollutant: evaluated.dominantPollutant,
      }
    }

    const effectiveRegulatoryResult = latestRegulatoryResult ? {
      ...latestRegulatoryResult,
      sensor_readings: lastNormalReading || latestRegulatoryResult.sensor_readings,
    } : null

    // Broadcast pembaruan ke klien segera agar UI merespons seketika
    await broadcastSensorUpdate({
      deviceId: device.id,
      reading: lastNormalReading,
      result: effectiveRegulatoryResult,
      realtimeResult,
      isHourlyRecalculated: false,
      status: 'Bermasalah',
      twentyFourHourAverage: null,
    }).catch(err => console.error('[sensor] Broadcast Bermasalah error:', err))

    return {
      reading: lastNormalReading,
      result: effectiveRegulatoryResult,
      realtimeResult,
      fuzzyDetails: null,
      ispuOfficial: null,
      twentyFourHourAverage: null,
      status: 'Bermasalah' as DeviceStatus,
      statusChanged,
      isHourlyRecalculated: false,
    }
  }

  // Simpan pembacaan sensor dengan sanitasi batas atas nilai anomali
  const safePm25 = (params.pm25 > SENSOR_PM25_MAX_THRESHOLD || isNaN(params.pm25)) ? 0 : Math.max(0, params.pm25)
  const safeCo   = (params.co   > SENSOR_CO_MAX_THRESHOLD   || isNaN(params.co))   ? 0 : Math.max(0, params.co)

  const reading = await insertSensorReading({
    device_id: params.device_id,
    pm25:      safePm25,
    co:        safeCo,
  })

  // Evaluasi ISPU regulasi per 1 jam dari akumulasi 24 jam (Permen LHK No. 14/2020)
  const now = new Date()
  const currentHourStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0, 0, 0)

  // Ambil record hasil ISPU terakhir untuk perangkat ini
  const { data: latestResult } = await supabase
    .from('air_quality_results')
    .select('*, sensor_readings(*)')
    .eq('device_id', device.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const alreadyCalculatedThisHour =
    latestResult && new Date(latestResult.created_at).getTime() >= currentHourStart.getTime()

  const shouldRecalculate = !alreadyCalculatedThisHour || (latestResult?.status === 'Mengumpulkan data') || params.force_recalculate === true

  let result: (AirQualityResult & { sensor_readings?: SensorReading | null }) | null = null
  let isHourlyRecalculated = false
  let fuzzyDetails: ReturnType<typeof evaluateAirQuality> | null = null
  let ispuOfficial: ReturnType<typeof calculateMasterISPU> | null = null
  let avg24h: TwentyFourHourAverage | null = null

  if (!shouldRecalculate && latestResult) {
    // Jam berjalan: tetap gunakan hasil ISPU jam ini dan sertakan pembacaan sensor terbaru
    result = {
      ...latestResult,
      sensor_readings: reading,
    }
    isHourlyRecalculated = false
  } else {
    // Memasuki jam baru atau paksa hitung ulang: hitung ISPU berdasarkan 24 jam ke belakang
    avg24h = await getTwentyFourHourAverageReadings(device.id, safePm25, safeCo)

    let fuzzyScore = 0
    let airQualityStatus: AirQualityStatus = 'Mengumpulkan data'
    let dominantPollutant: string | null = null

    const isComplete = avg24h.is24HourComplete || params.ignore_24h_constraint === true

    if (isComplete) {
      const fuzzy = evaluateAirQuality(avg24h.avgPm25, avg24h.avgCo)
      fuzzyDetails = fuzzy
      ispuOfficial = calculateMasterISPU(avg24h.avgPm25, avg24h.avgCo)
      fuzzyScore = fuzzy.score
      airQualityStatus = fuzzy.status as AirQualityStatus
      dominantPollutant = fuzzy.dominantPollutant
    }

    result = await insertAirQualityResult({
      reading_id:         reading.id,
      device_id:          device.id,
      fuzzy_score:        fuzzyScore,
      status:             airQualityStatus,
      dominant_pollutant: dominantPollutant,
    })
    result.sensor_readings = reading
    isHourlyRecalculated = true

    // Kirim Web Push publik jika siklus jam reguler memicu status bahaya
    if (isComplete && airQualityStatus !== 'Mengumpulkan data') {
      const { data: deviceLoc } = await supabase
        .from('devices')
        .select('locations(name)')
        .eq('id', device.id)
        .single()

      const locationName = (deviceLoc?.locations as { name?: string } | null)?.name ?? device.name
      const prevAirQualityStatus = (latestResult?.status as AirQualityStatus | null) ?? null

      lastRealtimePushRecord.set(device.id, { status: airQualityStatus, timestamp: Date.now() })

      sendPublicPushNotification({
        locationName,
        airQualityStatus,
        prevAirQualityStatus,
        fuzzyScore,
        pm25:                avg24h.avgPm25,
        co:                  avg24h.avgCo,
        airQualityResultId:  result.id,
        dominantPollutant,
      }).catch(err => console.error('[sensor] Gagal kirim push publik:', err))
    }
  }

  // Evaluasi mutu udara waktu nyata dan broadcast ke klien
  const realtimeFuzzy = evaluateAirQuality(params.pm25, params.co)
  const realtimeResult = {
    fuzzy_score: realtimeFuzzy.score,
    status: realtimeFuzzy.status as AirQualityStatus,
    dominant_pollutant: realtimeFuzzy.dominantPollutant,
  }

  // Broadcast seketika ke UI tanpa terhalang antrean email/telegram
  await broadcastSensorUpdate({
    deviceId: device.id,
    reading,
    result,
    realtimeResult,
    isHourlyRecalculated,
    status,
    twentyFourHourAverage: avg24h,
  }).catch(err => console.error('[sensor] Broadcast error:', err))

  // Deteksi perubahan status waktu nyata untuk pemicu notifikasi push publik
  let prevRealtimeStatus = lastRealtimeStatusMap.get(device.id)
  if (!prevRealtimeStatus) {
    const { data: prevReadings } = await supabase
      .from('sensor_readings')
      .select('pm25, co')
      .eq('device_id', device.id)
      .neq('id', reading.id)
      .order('created_at', { ascending: false })
      .limit(1)

    if (prevReadings && prevReadings.length > 0) {
      const prevFuzzy = evaluateAirQuality(Number(prevReadings[0].pm25), Number(prevReadings[0].co))
      prevRealtimeStatus = prevFuzzy.status as AirQualityStatus
    } else {
      prevRealtimeStatus = 'Baik'
    }
  }

  lastRealtimeStatusMap.set(device.id, realtimeResult.status)

  if (shouldSendPublicPush(prevRealtimeStatus, realtimeResult.status)) {
    const nowTs = Date.now()
    const lastPush = lastRealtimePushRecord.get(device.id)
    const isSpam = lastPush && (
      (lastPush.status === realtimeResult.status && nowTs - lastPush.timestamp < 60_000) ||
      (nowTs - lastPush.timestamp < 15_000)
    )

    if (!isSpam) {
      lastRealtimePushRecord.set(device.id, { status: realtimeResult.status, timestamp: nowTs })

      const { data: deviceLoc } = await supabase
        .from('devices')
        .select('locations(name)')
        .eq('id', device.id)
        .single()

      const locationName = (deviceLoc?.locations as { name?: string } | null)?.name ?? device.name

      sendPublicPushNotification({
        locationName,
        airQualityStatus: realtimeResult.status,
        prevAirQualityStatus: prevRealtimeStatus,
        fuzzyScore: realtimeResult.fuzzy_score,
        pm25: params.pm25,
        co: params.co,
        airQualityResultId: result?.id || null,
        dominantPollutant: realtimeResult.dominant_pollutant,
      }).catch(err => console.error('[sensor] Gagal kirim push waktu nyata:', err))
    }
  }

  return {
    reading,
    result,
    realtimeResult,
    fuzzyDetails,
    ispuOfficial,
    twentyFourHourAverage: avg24h,
    status,
    statusChanged,
    isHourlyRecalculated,
  }
}

