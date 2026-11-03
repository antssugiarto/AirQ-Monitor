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
import { getDeviceById, updateDeviceLastSeen } from '@/repositories/devices'
import { insertSensorReading } from '@/repositories/sensor-readings'
import { insertAirQualityResult } from '@/repositories/air-quality'
import { sendAdminNotification } from '@/services/notification'
import { sendPublicPushNotification, shouldSendPublicPush } from '@/services/push'
import { broadcastSensorUpdate } from '@/services/realtime'

const OFFLINE_THRESHOLD_MS = 15 * 1000
const SENSOR_DEAD_THRESHOLD = 0
export const SENSOR_PM25_MAX_THRESHOLD = 2000
export const SENSOR_CO_MAX_THRESHOLD = 200000

const lastRealtimeStatusMap = new Map<string, AirQualityStatus>()
const lastRealtimePushRecord = new Map<string, { status: AirQualityStatus; timestamp: number }>()
const deviceAbnormalCounter = new Map<string, number>()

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

async function wasAdminNotifiedOffline(deviceId: string): Promise<boolean> {
  try {
    const supabase = createAdminClient()
    const { data } = await supabase
      .from('notification_logs')
      .select('status_triggered')
      .eq('device_id', deviceId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    return data?.status_triggered === 'Nonaktif'
  } catch (err) {
    console.error('[sensor] Gagal cek riwayat notifikasi offline:', err)
    return false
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

async function updateDeviceSensorStatus(
  deviceId: string,
  pm25Status: 'Aktif' | 'Bermasalah',
  coStatus:   'Aktif' | 'Bermasalah',
) {
  const supabase = createAdminClient()
  await supabase
    .from('devices')
    .update({ sensor_pm25_status: pm25Status, sensor_co_status: coStatus })
    .eq('id', deviceId)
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

    const { data: readings, error } = await supabase
      .from('sensor_readings')
      .select('pm25, co, created_at')
      .eq('device_id', deviceId)
      .gte('created_at', twentyFourHoursAgo)
      .order('created_at', { ascending: true })

    const validReadings = (readings || []).filter(r => {
      const p = Number(r.pm25)
      const c = Number(r.co)
      return !isNaN(p) && p > SENSOR_DEAD_THRESHOLD && p <= SENSOR_PM25_MAX_THRESHOLD &&
             !isNaN(c) && c > SENSOR_DEAD_THRESHOLD && c <= SENSOR_CO_MAX_THRESHOLD
    })

    if (error || validReadings.length === 0) {
      return {
        avgPm25: Number(fallbackPm25.toFixed(1)),
        avgCo: Number(fallbackCo.toFixed(1)),
        sampleCount: 1,
        is24HourComplete: false,
        timeSpanHours: 0,
      }
    }

    const earliest = new Date(validReadings[0].created_at).getTime()
    const latest   = new Date(validReadings[validReadings.length - 1].created_at).getTime()
    const timeSpanHours = Number(((latest - earliest) / (60 * 60 * 1000)).toFixed(1))

    const sumPm25 = validReadings.reduce((acc, r) => acc + (Number(r.pm25) || 0), 0)
    const sumCo   = validReadings.reduce((acc, r) => acc + (Number(r.co) || 0), 0)
    const count   = validReadings.length

    const avgPm25 = Number((sumPm25 / count).toFixed(1))
    const avgCo   = Number((sumCo / count).toFixed(1))

    // Syarat kelengkapan 24 jam sesuai Permen LHK No. 14/2020:
    // Akumulasi data harus membentang minimal 23.5 jam dan memiliki minimal 10 titik sampel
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

  // Broadcast status Nonaktif ke semua client yang sedang membuka aplikasi
  await broadcastSensorUpdate({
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
    // Beri jeda 2 detik untuk memastikan paket data tidak sedang dalam transit HTTP
    await new Promise(resolve => setTimeout(resolve, 2000))

    const refreshed = await getDeviceById(deviceId)
    if (refreshed && refreshed.is_active) {
      return { device: refreshed, status: 'Aktif' as DeviceStatus, statusChanged: false }
    }

    const { email, telegramChatId } = await getAdminContact().catch(() => ({ email: '', telegramChatId: null }))
    await sendAdminNotification({
      deviceId: device.id,
      deviceName: device.name,
      status: 'Nonaktif',
      message: 'Perangkat nonaktif atau tidak mengirimkan data.',
      recipientEmail: email,
      telegramChatId,
    })
  }

  return { device, status: 'Nonaktif' as DeviceStatus, statusChanged: shouldNotify }
}

export async function processSensorData(params: SensorInput) {
  const device = await getDeviceById(params.device_id)
  if (!device) throw new Error('Device not found')

  // Jika perangkat sebelumnya Nonaktif (is_active = false), aktifkan kembali karena perangkat mengirim data
  const wasInactive = !device.is_active
  if (wasInactive) {
    const supabase = createAdminClient()
    await supabase.from('devices').update({ is_active: true }).eq('id', device.id)
    device.is_active = true
  }

  // 1. Cek apakah perangkat sebelumnya offline di database
  const wasOffline = wasInactive || !device.last_seen_at

  // 2. Hitung status kesehatan sensor dari pembacaan
  const { status: rawStatus, pm25Status: rawPm25Status, coStatus: rawCoStatus, message } = computeDeviceStatus(params.pm25, params.co)

  let status = rawStatus
  let pm25Status = rawPm25Status
  let coStatus = rawCoStatus

  if (rawStatus === 'Bermasalah') {
    const currentFailures = (deviceAbnormalCounter.get(device.id) ?? 0) + 1
    deviceAbnormalCounter.set(device.id, currentFailures)

    // Abaikan jika anomali baru terjadi 1 kali (minimal 2 kali berurutan)
    if (currentFailures < 2 && (device.sensor_pm25_status ?? 'Aktif') !== 'Bermasalah' && (device.sensor_co_status ?? 'Aktif') !== 'Bermasalah') {
      status = 'Aktif'
      pm25Status = 'Aktif'
      coStatus = 'Aktif'
    }
  } else {
    deviceAbnormalCounter.set(device.id, 0)
  }

  // 3. Deteksi perubahan status untuk notifikasi admin
  const prevPm25Status = device.sensor_pm25_status ?? 'Aktif'
  const prevCoStatus   = device.sensor_co_status   ?? 'Aktif'
  const prevStatus: DeviceStatus =
    wasOffline                                          ? 'Nonaktif' :
    (prevPm25Status === 'Bermasalah' || prevCoStatus === 'Bermasalah') ? 'Bermasalah' :
    'Aktif'

  let statusChanged = prevStatus !== status

  // Hanya kirim notifikasi Aktif jika admin sebelumnya menerima notifikasi Nonaktif
  if (wasOffline && status === 'Aktif') {
    const notifiedOffline = await wasAdminNotifiedOffline(device.id)
    if (!notifiedOffline) {
      statusChanged = false
    }
  }

  // JIKA SENSOR BERMASALAH: Langsung hentikan perhitungan dan pakai data terakhir saat normal
  if (status === 'Bermasalah') {
    // Perbarui status kesehatan sensor dan last_seen_at perangkat
    await updateDeviceLastSeen(device.id)
    await updateDeviceSensorStatus(device.id, pm25Status, coStatus)

    // Kirim notifikasi seketika bila ada perubahan status
    if (statusChanged) {
      const { email, telegramChatId } = await getAdminContact().catch(() => ({ email: '', telegramChatId: null }))
      await sendAdminNotification({
        deviceId:       device.id,
        deviceName:     device.name,
        status:         'Bermasalah',
        message,
        recipientEmail: email,
        telegramChatId,
      }).catch(err => console.error('[sensor] Gagal kirim notif status Bermasalah:', err))
    }

    // Ambil data kualitas udara regulasi terakhir yang tercatat di database
    const supabase = createAdminClient()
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

    // Broadcast pembaruan ke klien: result adalah data regulasi asli, realtimeResult adalah data waktu nyata
    broadcastSensorUpdate({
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

  // 4. Simpan pembacaan sensor mentah (dicatat setiap 5 detik)
  // Pengamanan batas atas & sanitasi: Nilai anomali di luar batas wajar disanitasi agar tidak merusak grafik
  const safePm25 = (params.pm25 > SENSOR_PM25_MAX_THRESHOLD || isNaN(params.pm25)) ? 0 : Math.max(0, params.pm25)
  const safeCo   = (params.co   > SENSOR_CO_MAX_THRESHOLD   || isNaN(params.co))   ? 0 : Math.max(0, params.co)

  const reading = await insertSensorReading({
    device_id: params.device_id,
    pm25:      safePm25,
    co:        safeCo,
  })

  // 5. Evaluasi ISPU dan fuzzy logic tepat pada setiap pergantian jam genap (01:00, 02:00, dst.)
  // Sesuai Permen LHK No. 14/2020 Pasal 6 ayat (1):
  // Perhitungan ISPU dilakukan setiap 1 jam dari data pemantauan 24 jam secara terus-menerus.
  const supabase = createAdminClient()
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

  const shouldRecalculate = !alreadyCalculatedThisHour || params.force_recalculate === true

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
    // Memasuki jam genap baru atau paksa hitung ulang: hitung ISPU berdasarkan 24 jam ke belakang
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

    // Kirim Web Push publik hanya jika siklus jam genap (atau pengujian) memicu perubahan status ke/di dalam zona bahaya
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

  // 6. Perbarui last_seen_at dan status sensor perangkat
  await updateDeviceLastSeen(device.id)
  await updateDeviceSensorStatus(device.id, pm25Status, coStatus)

  // 7. Kirim notifikasi ke admin bila ada perubahan status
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

  // 8. Evaluasi ISPU instan (real-time) dan kirim broadcast ke klien
  const realtimeFuzzy = evaluateAirQuality(params.pm25, params.co)
  const realtimeResult = {
    fuzzy_score: realtimeFuzzy.score,
    status: realtimeFuzzy.status as AirQualityStatus,
    dominant_pollutant: realtimeFuzzy.dominantPollutant,
  }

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

  broadcastSensorUpdate({
    deviceId: device.id,
    reading,
    result,
    realtimeResult,
    isHourlyRecalculated,
    status,
    twentyFourHourAverage: avg24h,
  }).catch(err => console.error('[sensor] Broadcast error:', err))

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

