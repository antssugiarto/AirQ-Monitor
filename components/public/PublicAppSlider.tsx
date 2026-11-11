"use client"

import { useState, useEffect, useRef, useCallback, useMemo, startTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Location, Device, DeviceStatus, AirQualityResultWithReading, SensorReading, RealtimeSensorPayload, IspuMode } from '@/types'
import { Profile, AdaptiveProtocolItem } from '@/lib/constants/recommendations'
import { triggerSegmentTransition } from '@/components/common/GlobalSegmentTransition'
import DashboardClient from './DashboardClient'
import RekomendasiMitigasiClient from './RekomendasiMitigasiClient'

export type TransitionPhase = 'idle' | 'shrinking' | 'expanded' | 'expanding'

interface PublicAppSliderProps {
  initialView: 'home' | 'rekomendasi'
  locations: Location[]
  devices: Device[]
  recentResults: AirQualityResultWithReading[]
  initialActiveDeviceId?: string | null
  initialNearestSensor?: { location: Location; distance: number } | null
  initialAiData?: Record<string, { narrative: string; recommendations: Record<string, string[]>; protocols?: Record<string, AdaptiveProtocolItem[]> | null }>
  initialProfile?: Profile
  initialPushSubscribed?: boolean
  initialIspuMode?: IspuMode
  initialLastValidReadings?: Record<string, { deviceId: string; fuzzyScore: number; status: string; pm25: number; co: number; timestamp: string | null }>
}

export default function PublicAppSlider({
  initialView,
  locations,
  devices,
  recentResults,
  initialActiveDeviceId,
  initialNearestSensor,
  initialAiData,
  initialProfile,
  initialPushSubscribed,
  initialIspuMode = 'realtime',
  initialLastValidReadings,
}: PublicAppSliderProps) {
  const router = useRouter()
  const isDirectRekomendasi = initialView === 'rekomendasi'
  const [view, setView] = useState<'home' | 'rekomendasi'>(initialView)
  const [transitionPhase, setTransitionPhase] = useState<TransitionPhase>(
    isDirectRekomendasi ? 'expanded' : 'idle'
  )
  const animTimerRef = useRef<NodeJS.Timeout | null>(null)
  const supabase = useMemo(() => createClient(), [])

  // Mode perhitungan ISPU yang disinkronkan antartampilan dan cookie SSR
  const [ispuMode, setIspuMode] = useState<IspuMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('airq-ispu-mode') as IspuMode
      if (saved === 'realtime' || saved === 'regulatory') return saved
    }
    return initialIspuMode || 'realtime'
  })

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('airq-ispu-mode') as IspuMode
      if (saved === 'realtime' || saved === 'regulatory') {
        document.cookie = `airq-ispu-mode=${saved}; path=/; max-age=31536000; SameSite=Lax`
      } else if (initialIspuMode) {
        document.cookie = `airq-ispu-mode=${initialIspuMode}; path=/; max-age=31536000; SameSite=Lax`
        localStorage.setItem('airq-ispu-mode', initialIspuMode)
      }
    }
  }, [initialIspuMode])

  const handleIspuModeChange = useCallback((mode: IspuMode) => {
    startTransition(() => {
      setIspuMode(mode)
    })
    if (typeof window !== 'undefined') {
      localStorage.setItem('airq-ispu-mode', mode)
      document.cookie = `airq-ispu-mode=${mode}; path=/; max-age=31536000; SameSite=Lax`
    }
  }, [])

  // State sinkronisasi realtime antartampilan
  const [liveResults, setLiveResults] = useState<AirQualityResultWithReading[]>(recentResults)
  const [liveReadings, setLiveReadings] = useState<SensorReading[]>([])
  const [liveDevices, setLiveDevices] = useState<Device[]>(devices)
  const [liveLocations, setLiveLocations] = useState<Location[]>(locations)

  // Inisialisasi daftar perangkat & lokasi jika prop awal kosong
  useEffect(() => {
    if (liveDevices.length === 0) {
      supabase.from('devices').select('*').order('name').then(({ data }) => {
        if (data && data.length > 0) setLiveDevices(data as Device[])
      })
    }
    if (liveLocations.length === 0) {
      supabase.from('locations').select('*').order('name').then(({ data }) => {
        if (data && data.length > 0) setLiveLocations(data as Location[])
      })
    }
  }, [liveDevices.length, liveLocations.length, supabase])

  // Pemetaan data kualitas udara per perangkat
  const latestDataMap = useMemo(() => {
    const map = new Map<string, AirQualityResultWithReading>()
    liveResults.forEach(r => { if (!map.has(r.device_id)) map.set(r.device_id, r) })
    return map
  }, [liveResults])

  // Perangkat aktif awal dipilih dari perangkat terdekat (cookie / props / localStorage)
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(() => {
    if (initialActiveDeviceId && devices.some(d => d.id === initialActiveDeviceId)) {
      return initialActiveDeviceId
    }
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('airq-nearest-device-id')
      if (saved && devices.some(d => d.id === saved)) return saved
    }
    const firstWithData = devices.find(d => recentResults.some(r => r.device_id === d.id))
    return firstWithData?.id ?? (devices[0]?.id ?? null)
  })

  // Penentuan ID perangkat aktif tanpa membatalkan pilihan pengguna
  const effectiveActiveDeviceId = useMemo(() => {
    if (activeDeviceId && liveDevices.some(d => d.id === activeDeviceId)) {
      return activeDeviceId
    }
    const devWithData = liveDevices.find(d => latestDataMap.has(d.id))
    if (devWithData) return devWithData.id
    if (liveResults.length > 0 && liveResults[0]?.device_id) {
      return liveResults[0].device_id
    }
    return activeDeviceId || (liveDevices[0]?.id ?? null)
  }, [activeDeviceId, latestDataMap, liveDevices, liveResults])

  useEffect(() => {
    if (effectiveActiveDeviceId && effectiveActiveDeviceId !== activeDeviceId && !activeDeviceId) {
      setActiveDeviceId(effectiveActiveDeviceId)
    }
  }, [effectiveActiveDeviceId, activeDeviceId])

  // Pembaruan data pembacaan sensor dan hasil kalkulasi ISPU
  const applySensorUpdate = useCallback((
    deviceId: string,
    reading?: SensorReading | null,
    result?: Partial<AirQualityResultWithReading> | null,
    payloadStatus?: string
  ) => {
    if (!deviceId) return

    if (reading) {
      setLiveReadings(prev => {
        if (prev.some(r => r.id && r.id === reading.id)) return prev
        return [reading, ...prev].slice(0, 120)
      })
    }

    setLiveResults(prev => {
      const existingIdx = prev.findIndex(item => item.device_id === deviceId)
      if (existingIdx === -1) {
        const newItem: AirQualityResultWithReading = (result && result.id)
          ? {
              id: result.id,
              reading_id: result.reading_id || reading?.id || '',
              device_id: deviceId,
              fuzzy_score: result.fuzzy_score ?? 0,
              status: result.status ?? 'Mengumpulkan data',
              dominant_pollutant: result.dominant_pollutant ?? null,
              created_at: result.created_at || new Date().toISOString(),
              sensor_readings: reading || result.sensor_readings,
            }
          : {
              id: `live-${Date.now()}`,
              reading_id: reading?.id || '',
              device_id: deviceId,
              status: 'Mengumpulkan data',
              fuzzy_score: 0,
              dominant_pollutant: null,
              created_at: reading?.created_at || new Date().toISOString(),
              sensor_readings: reading,
            }
        return [newItem, ...prev].slice(0, 100)
      }

      return prev.map((item, idx) => {
        if (idx === existingIdx) {
          return {
            ...item,
            ...(result || {}),
            sensor_readings: reading || item.sensor_readings || result?.sensor_readings,
          }
        }
        return item
      })
    })

    setActiveDeviceId(curr => {
      if (!curr) return deviceId
      const currentHasData = liveResults.some(r => r.device_id === curr)
      return currentHasData ? curr : deviceId
    })

    const nowIso = new Date().toISOString()
    setLiveDevices(prev => {
      if (!prev.some(d => d.id === deviceId)) {
        supabase.from('devices').select('*').order('name').then(({ data }) => {
          if (data && data.length > 0) setLiveDevices(data as Device[])
        })
        return prev
      }
      return prev.map(d => {
        if (d.id === deviceId) {
          let effStatus: DeviceStatus = (payloadStatus as DeviceStatus) || 'Aktif'
          let pmStatus: 'Aktif' | 'Bermasalah' = d.sensor_pm25_status || 'Aktif'
          let coStatus: 'Aktif' | 'Bermasalah' = d.sensor_co_status || 'Aktif'

          if (payloadStatus) {
            effStatus = payloadStatus as DeviceStatus
            pmStatus = payloadStatus === 'Bermasalah' ? 'Bermasalah' : (payloadStatus === 'Aktif' ? 'Aktif' : pmStatus)
            coStatus = payloadStatus === 'Bermasalah' ? 'Bermasalah' : (payloadStatus === 'Aktif' ? 'Aktif' : coStatus)
          } else if (reading) {
            const pm = Number(reading.pm25)
            const co = Number(reading.co)
            const pmBad = isNaN(pm) || pm <= 0 || pm > 2000
            const coBad = isNaN(co) || co <= 0 || co > 200000
            if (pmBad || coBad) {
              effStatus = 'Bermasalah'
              pmStatus = pmBad ? 'Bermasalah' : 'Aktif'
              coStatus = coBad ? 'Bermasalah' : 'Aktif'
            } else {
              effStatus = 'Aktif'
              pmStatus = 'Aktif'
              coStatus = 'Aktif'
            }
          }

          return {
            ...d,
            is_active: effStatus === 'Nonaktif' ? false : true,
            last_seen_at: effStatus === 'Nonaktif' ? d.last_seen_at : (reading?.created_at || nowIso),
            sensor_pm25_status: pmStatus,
            sensor_co_status: coStatus,
          }
        }
        return d
      })
    })

    setLiveLocations(prev => {
      if (prev.length === 0) {
        supabase.from('locations').select('*').order('name').then(({ data }) => {
          if (data && data.length > 0) setLiveLocations(data as Location[])
        })
      }
      return prev
    })
  }, [liveResults, supabase])

  // Muat pembacaan sensor terbaru saat perangkat berganti
  useEffect(() => {
    const targetId = effectiveActiveDeviceId || activeDeviceId
    if (!targetId) return
    let isMounted = true
    supabase
      .from('sensor_readings')
      .select('*')
      .eq('device_id', targetId)
      .order('created_at', { ascending: false })
      .limit(60)
      .then(({ data }) => {
        if (isMounted && data) {
          setLiveReadings(data as SensorReading[])
        }
      })
    return () => { isMounted = false }
  }, [effectiveActiveDeviceId, activeDeviceId, supabase])

  // Langganan pembaruan WebSocket realtime dan Postgres changes
  useEffect(() => {
    const channel = supabase
      .channel('dashboard:realtime')
      .on('broadcast', { event: 'sensor_update' }, ({ payload }: { payload: RealtimeSensorPayload }) => {
        if (!payload?.deviceId) return
        applySensorUpdate(payload.deviceId, payload.reading, payload.result, payload.status)
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sensor_readings' }, (payload) => {
        const newReading = payload.new as SensorReading
        if (!newReading?.device_id) return
        applySensorUpdate(newReading.device_id, newReading)
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'air_quality_results' }, async (payload) => {
        const newResult = payload.new as AirQualityResultWithReading
        const { data: reading } = await supabase
          .from('sensor_readings')
          .select('*')
          .eq('id', newResult.reading_id)
          .single()
        applySensorUpdate(newResult.device_id, reading as SensorReading, newResult)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'devices' }, (payload) => {
        if (payload.eventType === 'UPDATE') {
          const updated = payload.new as Device
          setLiveDevices(prev => prev.map(d => d.id === updated.id ? { ...d, ...updated } : d))
        } else if (payload.eventType === 'INSERT') {
          const newDev = payload.new as Device
          setLiveDevices(prev => prev.some(d => d.id === newDev.id) ? prev : [...prev, newDev])
        } else if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id: string }).id
          setLiveDevices(prev => prev.filter(d => d.id !== oldId))
        }
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [supabase, applySensorUpdate])

  // Sinkronisasi data cadangan setiap 8 detik
  useEffect(() => {
    const timer = setInterval(async () => {
      const { data: latest } = await supabase
        .from('air_quality_results')
        .select('*, sensor_readings(*)')
        .order('created_at', { ascending: false })
        .limit(50)

      if (latest && latest.length > 0) {
        setLiveResults(prev => {
          if (prev.length === 0) return latest as AirQualityResultWithReading[]
          return prev
        })
      }
    }, 8000)

    return () => clearInterval(timer)
  }, [supabase])

  // Navigasi ke Halaman Login / Admin dengan Brand Loading Transition
  const handleNavigateToAuth = useCallback(async () => {
    triggerSegmentTransition()
    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()

      // Cek apakah sesi sudah kedaluwarsa karena tidak aktif > 15 menit
      const lastActivityMatch = document.cookie
        .split('; ')
        .find(row => row.startsWith('airq_last_activity='))
      const lastActivityVal = lastActivityMatch?.split('=')[1] || localStorage.getItem('airq_admin_last_activity')
      const isIdle = !!lastActivityVal && (Date.now() - parseInt(lastActivityVal, 10)) > 15 * 60 * 1000

      if (!session || isIdle) {
        if (isIdle) {
          await supabase.auth.signOut()
          document.cookie = 'airq_last_activity=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'
          localStorage.removeItem('airq_admin_last_activity')
        }
        router.push('/login')
        return
      }

      router.push('/admin')
    } catch {
      router.push('/login')
    }
  }, [router])

  // Buka Rekomendasi Mitigasi (Hero Shrink Transition)
  const openRekomendasi = useCallback(
    (pushHistory = true) => {
      if (animTimerRef.current) clearTimeout(animTimerRef.current)

      window.scrollTo({ top: 0, behavior: 'instant' })

      setView('rekomendasi')
      setTransitionPhase('shrinking')

      if (pushHistory) {
        window.history.pushState({ view: 'rekomendasi' }, '', '/rekomendasi-mitigasi')
      }
      document.title = 'AirQ Monitor'

      // Setelah animasi mengecil selesai (560ms), masuki fase expanded
      animTimerRef.current = setTimeout(() => {
        setTransitionPhase('expanded')
      }, 560)
    },
    []
  )

  // Tutup Rekomendasi Mitigasi (Hero Expand Transition)
  const closeRekomendasi = useCallback(
    (pushHistory = true) => {
      if (animTimerRef.current) clearTimeout(animTimerRef.current)

      window.scrollTo({ top: 0, behavior: 'instant' })
      setTransitionPhase('expanding')

      if (pushHistory) {
        window.history.pushState({ view: 'home' }, '', '/')
      }
      document.title = 'AirQ Monitor'

      // Setelah animasi membesar kembali ke 100dvh selesai (500ms), kembali ke beranda
      animTimerRef.current = setTimeout(() => {
        setView('home')
        setTransitionPhase('idle')
        window.scrollTo({ top: 0, behavior: 'instant' })
      }, 500)
    },
    []
  )

  // Nonaktifkan scroll restoration otomatis browser dan selalu reset ke atas
  useEffect(() => {
    if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual'
    }

    const resetToTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      })
    }

    resetToTop()

    const handlePageShow = () => {
      resetToTop()
    }

    window.addEventListener('pageshow', handlePageShow)
    return () => {
      window.removeEventListener('pageshow', handlePageShow)
    }
  }, [])

  // Selalu reset scroll ke paling atas saat beralih antara home dan rekomendasi
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    })
  }, [view])

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (animTimerRef.current) clearTimeout(animTimerRef.current)
    }
  }, [])

  // Sinkronisasi navigasi tombol Back / Forward browser
  useEffect(() => {
    const handlePopState = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      const isRekomendasiPath = window.location.pathname.includes('rekomendasi-mitigasi')
      if (isRekomendasiPath) {
        if (view !== 'rekomendasi') openRekomendasi(false)
      } else {
        if (view === 'rekomendasi') closeRekomendasi(false)
      }
    }

    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
  }, [view, openRekomendasi, closeRekomendasi])

  return (
    <div className="w-full min-h-screen relative overflow-x-hidden bg-[#F7F5F2]">
      {view === 'home' && (
        <div className="w-full min-h-screen">
          <DashboardClient
            locations={liveLocations}
            devices={liveDevices}
            recentResults={liveResults}
            liveReadings={liveReadings}
            activeDeviceId={effectiveActiveDeviceId || activeDeviceId}
            initialNearestSensor={initialNearestSensor}
            onDeviceChange={setActiveDeviceId}
            onSensorUpdate={applySensorUpdate}
            initialAiData={initialAiData}
            initialProfile={initialProfile}
            initialPushSubscribed={initialPushSubscribed}
            onNavigateToRekomendasi={() => openRekomendasi(true)}
            onNavigateToAuth={handleNavigateToAuth}
            ispuMode={ispuMode}
            onIspuModeChange={handleIspuModeChange}
            initialLastValidReadings={initialLastValidReadings}
          />
        </div>
      )}

      {view === 'rekomendasi' && (
        <div className="w-full min-h-screen bg-[#F7F5F2]">
          <RekomendasiMitigasiClient
            locations={liveLocations}
            devices={liveDevices}
            latestResults={liveResults}
            activeDeviceId={effectiveActiveDeviceId || activeDeviceId}
            onDeviceChange={setActiveDeviceId}
            initialAiData={initialAiData}
            initialProfile={initialProfile}
            initialPushSubscribed={initialPushSubscribed}
            onNavigateToHome={() => closeRekomendasi(true)}
            onNavigateToAuth={handleNavigateToAuth}
            transitionPhase={transitionPhase}
            onShrinkComplete={() => setTransitionPhase('expanded')}
            ispuMode={ispuMode}
            initialLastValidReadings={initialLastValidReadings}
          />
        </div>
      )}
    </div>
  )
}
