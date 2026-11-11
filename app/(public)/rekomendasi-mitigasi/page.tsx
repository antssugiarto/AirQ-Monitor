import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import PublicAppSlider from '@/components/public/PublicAppSlider'
import { profiles, Profile } from '@/lib/constants/recommendations'
import { IspuMode } from '@/types'
import { loadInitialAiData } from '@/lib/server/loadInitialAiData'
import { loadLastValidReadings } from '@/lib/server/loadLastValidReadings'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export const metadata = {
  title: 'AirQ Monitor',
  description: 'Panduan dan rekomendasi mitigasi kualitas udara berdasarkan skor kualitas udara.',
}

export default async function RekomendasiPage() {
  const cookieStore = await cookies()
  const rawProfile = cookieStore.get('airq-profile')?.value
  const initialProfile: Profile = (rawProfile && profiles.some(p => p.id === rawProfile))
    ? (rawProfile as Profile)
    : 'general'
  const rawIspuMode = cookieStore.get('airq-ispu-mode')?.value
  const initialIspuMode: IspuMode = (rawIspuMode === 'regulatory' || rawIspuMode === 'realtime')
    ? rawIspuMode
    : 'realtime'
  const initialPushSubscribed = cookieStore.get('airq_push_subscribed')?.value === 'true'

  const supabase = createAdminClient()

  const [
    { data: locations },
    { data: devices },
    { data: recentResults },
  ] = await Promise.all([
    supabase.from('locations').select('*').order('name'),
    supabase.from('devices').select('*').order('name'),
    supabase
      .from('air_quality_results')
      .select('*, sensor_readings(*)')
      .order('created_at', { ascending: false })
      .limit(100),
  ])

  const deviceIds = (devices || []).map(d => d.id)
  const initialLastValidReadings = await loadLastValidReadings(supabase, deviceIds)

  // Sinkronkan pembacaan realtime terbaru ke recentResults untuk SSR
  const resultsList = [...(recentResults || [])]
  if (initialLastValidReadings) {
    for (const r of resultsList) {
      const latest = initialLastValidReadings[r.device_id]
      if (latest && latest.timestamp) {
        const currentReadingTime = r.sensor_readings?.created_at
          ? new Date(r.sensor_readings.created_at).getTime()
          : 0
        const latestReadingTime = new Date(latest.timestamp).getTime()
        if (latestReadingTime > currentReadingTime) {
          r.fuzzy_score = latest.fuzzyScore
          r.status = latest.status
          r.created_at = latest.timestamp
          r.sensor_readings = {
            id: r.sensor_readings?.id || `sr-${latestReadingTime}`,
            device_id: latest.deviceId,
            pm25: latest.pm25,
            co: latest.co,
            created_at: latest.timestamp,
            recorded_at: latest.timestamp,
          } as any
        }
      }
    }
  }

  // Pastikan seluruh perangkat terdaftar memiliki entri data awal
  const existingDeviceIds = new Set(resultsList.map(r => r.device_id))
  for (const dev of (devices || [])) {
    if (!existingDeviceIds.has(dev.id)) {
      const latest = initialLastValidReadings?.[dev.id]
      const ts = latest?.timestamp || dev.last_seen_at || dev.created_at || new Date().toISOString()
      resultsList.push({
        id: `device-${dev.id}`,
        reading_id: `sr-${dev.id}`,
        device_id: dev.id,
        fuzzy_score: latest?.fuzzyScore ?? 0,
        status: latest?.status ?? 'Menunggu data',
        dominant_pollutant: null,
        created_at: ts,
        sensor_readings: latest ? {
          id: `sr-${dev.id}`,
          device_id: dev.id,
          pm25: latest.pm25,
          co: latest.co,
          created_at: ts,
          recorded_at: ts,
        } as any : null,
      } as any)
      existingDeviceIds.add(dev.id)
    }
  }

  const initialAiData = await loadInitialAiData(supabase, resultsList, initialLastValidReadings)

  return (
    <PublicAppSlider
      initialView="rekomendasi"
      locations={locations || []}
      devices={devices || []}
      recentResults={resultsList}
      initialAiData={initialAiData}
      initialProfile={initialProfile}
      initialPushSubscribed={initialPushSubscribed}
      initialIspuMode={initialIspuMode}
      initialLastValidReadings={initialLastValidReadings}
    />
  )
}
