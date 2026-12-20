import webpush from 'web-push'
import { getAllPushSubscriptions, deletePushSubscription } from '@/repositories/push-subscriptions'
import { insertNotificationLog } from '@/repositories/notifications'
import { AirQualityStatus } from '@/types'
import { generateAiRecommendation } from '@/services/ai'
import { getPermenLhkFallbackNarrative } from '@/lib/constants/recommendations'

function initVapid() {
  const pub  = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY

  if (!pub || !priv || pub.startsWith('GANTI') || priv.startsWith('GANTI')) return false

  const subject = process.env.SMTP_USER ? `mailto:${process.env.SMTP_USER}` : 'mailto:noreply@example.com'
  webpush.setVapidDetails(subject, pub, priv)
  return true
}

const DANGER_ZONE: AirQualityStatus[] = ['Tidak Sehat', 'Sangat Tidak Sehat', 'Berbahaya']
const SEVERITY: Record<AirQualityStatus, number> = {
  'Mengumpulkan data': -1,
  'Baik':              0,
  'Sedang':            1,
  'Tidak Sehat':       2,
  'Sangat Tidak Sehat':3,
  'Berbahaya':         4,
}

function inDangerZone(status: AirQualityStatus): boolean {
  return DANGER_ZONE.includes(status)
}

/** Kembalikan true jika kondisi push notifikasi perlu dikirim berdasarkan 3 rule */
export function shouldSendPublicPush(
  prev: AirQualityStatus | null,
  curr: AirQualityStatus,
): boolean {
  // Jika tidak ada riwayat status sebelumnya, anggap status awal aman
  const prevStatus = prev ?? 'Baik'

  const wasDanger = inDangerZone(prevStatus)
  const isDanger  = inDangerZone(curr)

  // Rule 1: Masuk zona bahaya dari zona aman
  if (!wasDanger && isDanger) return true

  // Rule 2: Eskalasi lebih parah di dalam zona bahaya
  if (wasDanger && isDanger && SEVERITY[curr] > SEVERITY[prevStatus]) return true

  // Rule 3: Keluar dari zona bahaya (pulih ke zona aman)
  if (wasDanger && !isDanger) return true

  return false
}

// Tipe payload push

export interface PublicPushPayload {
  locationName:         string
  airQualityStatus:     AirQualityStatus
  prevAirQualityStatus: AirQualityStatus | null
  fuzzyScore:           number
  pm25:                 number
  co:                   number
  airQualityResultId?:  string | null
  dominantPollutant?:   string | null
  narrative?:           string
  forceSend?:           boolean
}

// Kirim notifikasi push ke seluruh subscriber

export async function sendPublicPushNotification(p: PublicPushPayload): Promise<void> {
  if (!initVapid()) {
    console.warn('[push] VAPID keys belum dikonfigurasi, skip push notification.')
    return
  }

  // Cek apakah memenuhi salah satu dari 3 rule sebelum mengirim (kecuali jika forceSend diaktifkan untuk pengujian)
  if (!p.forceSend && !shouldSendPublicPush(p.prevAirQualityStatus, p.airQualityStatus)) {
    return
  }

  const subscriptions = await getAllPushSubscriptions()
  if (subscriptions.length === 0) return

  // Ambil narasi rekomendasi (AI / cache / fallback)
  let narrative = p.narrative
  if (!narrative) {
    try {
      const aiRec = await generateAiRecommendation({
        status: p.airQualityStatus,
        score: p.fuzzyScore,
        pm25: p.pm25,
        co: p.co,
        dominantPollutant: p.dominantPollutant,
        resultId: p.airQualityResultId || undefined,
      })
      narrative = aiRec?.narrative
    } catch (err) {
      console.warn('[push] Gagal memuat ringkasan rekomendasi AI:', err)
    }
  }

  if (!narrative) {
    narrative = getPermenLhkFallbackNarrative(p.airQualityStatus)
  }

  const body = [
    `Status: ${p.airQualityStatus} (Skor ${Math.round(p.fuzzyScore)})`,
    `PM2.5: ${p.pm25.toFixed(1)} µg/m³, CO: ${p.co.toFixed(1)} µg/m³.`,
    narrative,
  ].join('\n')

  const payload = JSON.stringify({
    title: `Pembaruan Kualitas Udara \u2014 ${p.locationName}`,
    body,
    badge: '/icon-badge.png',
    icon:  '/icon-192.png',
    data:  { url: '/rekomendasi-mitigasi' },
  })

  const results = await Promise.allSettled(
    subscriptions.map(sub =>
      webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
      )
    )
  )

  // Hapus subscription yang sudah tidak valid (410 Gone)
  for (let i = 0; i < results.length; i++) {
    const result = results[i]
    if (result.status === 'rejected') {
      const err = result.reason
      if (err?.statusCode === 410) {
        await deletePushSubscription(subscriptions[i].endpoint).catch(() => null)
      }
    }
  }

  const successCount = results.filter(r => r.status === 'fulfilled').length

  // Catat log sekali untuk broadcast ini
  await insertNotificationLog({
    air_quality_result_id: p.airQualityResultId || null,
    channel:    'push',
    message:    `Pembaruan Kualitas Udara — ${p.locationName}. Status: ${p.airQualityStatus} (Skor ${Math.round(p.fuzzyScore)}). ${narrative}`,
    is_success: successCount > 0,
  }).catch(err => console.error('[push] Gagal log push:', err))
}

