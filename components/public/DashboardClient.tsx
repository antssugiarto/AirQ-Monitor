"use client"

import { useState, useEffect, useRef, useMemo, useCallback, startTransition } from 'react'
import Image from 'next/image'
import { createClient } from '@/lib/supabase/client'
import { Location, Device, AirQualityResultWithReading, SensorReading, IspuMode } from '@/types'
import { Profile } from '@/lib/constants/recommendations'
import GeoLocationSection from './GeoLocationSection'
import WeatherHero from './WeatherHero'
import InteractiveMapWrapper from './InteractiveMapWrapper'
import TrendTabs from './TrendTabs'
import AnimateInView from './AnimateInView'
import BackToTopButton from './BackToTopButton'

interface Props {
  locations: Location[]
  devices: Device[]
  recentResults: AirQualityResultWithReading[]
  liveReadings?: SensorReading[]
  activeDeviceId?: string | null
  initialNearestSensor?: { location: Location; distance: number } | null
  onDeviceChange?: (deviceId: string) => void
  onSensorUpdate?: (deviceId: string, reading?: SensorReading | null, result?: Partial<AirQualityResultWithReading> | null, payloadStatus?: string) => void
  initialAiData?: Record<string, { narrative: string; recommendations: Record<string, string[]> }>
  initialProfile?: Profile
  initialPushSubscribed?: boolean
  onNavigateToRekomendasi?: () => void
  onNavigateToAuth?: () => void
  ispuMode?: IspuMode
  onIspuModeChange?: (mode: IspuMode) => void
  initialLastValidReadings?: Record<string, { deviceId: string; fuzzyScore: number; status: string; pm25: number; co: number; timestamp: string | null }>
}

// Tampilan dashboard utama beranda publik
export default function DashboardClient({
  locations,
  devices,
  recentResults,
  liveReadings: propsLiveReadings,
  activeDeviceId: propsActiveDeviceId,
  initialNearestSensor,
  onDeviceChange: propsOnDeviceChange,
  onSensorUpdate: propsOnSensorUpdate,
  initialAiData,
  initialProfile,
  initialPushSubscribed,
  onNavigateToRekomendasi,
  onNavigateToAuth,
  ispuMode: propsIspuMode,
  onIspuModeChange: propsOnIspuModeChange,
  initialLastValidReadings,
}: Props) {
  const [internalResults, setInternalResults] = useState<AirQualityResultWithReading[]>(recentResults)
  const [internalReadings, setInternalReadings] = useState<SensorReading[]>([])
  const [internalDevices, setInternalDevices] = useState<Device[]>(devices)
  const [internalLocations, setInternalLocations] = useState<Location[]>(locations)
  const [internalActiveId, setInternalActiveId] = useState<string | null>(() => {
    if (propsActiveDeviceId && devices.some(d => d.id === propsActiveDeviceId)) {
      return propsActiveDeviceId
    }
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('airq-nearest-device-id')
      if (saved && devices.some(d => d.id === saved)) return saved
    }
    const firstWithData = devices.find(d => recentResults.some(r => r.device_id === d.id))
    return firstWithData?.id ?? (devices[0]?.id ?? null)
  })

  const [internalIspuMode, setInternalIspuMode] = useState<IspuMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('airq-ispu-mode') as IspuMode
      if (saved === 'realtime' || saved === 'regulatory') return saved
    }
    return propsIspuMode || 'realtime'
  })
  const currentIspuMode = propsIspuMode !== undefined ? propsIspuMode : internalIspuMode

  const handleIspuModeChange = (mode: IspuMode) => {
    if (propsOnIspuModeChange) {
      propsOnIspuModeChange(mode)
    } else {
      startTransition(() => {
        setInternalIspuMode(mode)
      })
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem('airq-ispu-mode', mode)
      document.cookie = `airq-ispu-mode=${mode}; path=/; max-age=31536000; SameSite=Lax`
    }
  }

  const liveResults   = recentResults.length > 0 ? recentResults : internalResults
  const liveDevices   = devices.length > 0 ? devices : internalDevices
  const liveLocations = locations.length > 0 ? locations : internalLocations
  const liveReadings  = propsLiveReadings ?? internalReadings
  const activeDeviceId = propsActiveDeviceId !== undefined ? propsActiveDeviceId : internalActiveId

  const [isTransitioningData, setIsTransitioningData] = useState(false)
  const transitionTimerRef = useRef<NodeJS.Timeout | null>(null)
  const supabase = createClient()

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [])

  useEffect(() => {
    if (liveDevices.length === 0) {
      supabase.from('devices').select('*').order('name').then(({ data }) => {
        if (data && data.length > 0) setInternalDevices(data)
      })
    }
    if (liveLocations.length === 0) {
      supabase.from('locations').select('*').order('name').then(({ data }) => {
        if (data && data.length > 0) setInternalLocations(data)
      })
    }
  }, [liveDevices.length, liveLocations.length, supabase])

  const latestPerDevice = useMemo(() => {
    const map = new Map<string, any>()
    liveResults.forEach(r => { if (!map.has(r.device_id)) map.set(r.device_id, r) })
    return map
  }, [liveResults])

  const effectiveActiveDeviceId = useMemo(() => {
    if (activeDeviceId && liveDevices.some(d => d.id === activeDeviceId)) {
      return activeDeviceId
    }
    const devWithData = liveDevices.find(d => latestPerDevice.has(d.id))
    if (devWithData) return devWithData.id
    if (liveResults.length > 0 && liveResults[0]?.device_id) {
      return liveResults[0].device_id
    }
    return activeDeviceId || (liveDevices[0]?.id ?? null)
  }, [activeDeviceId, latestPerDevice, liveDevices, liveResults])

  useEffect(() => {
    if (effectiveActiveDeviceId && effectiveActiveDeviceId !== activeDeviceId && !activeDeviceId) {
      if (propsOnDeviceChange) {
        propsOnDeviceChange(effectiveActiveDeviceId)
      } else {
        setInternalActiveId(effectiveActiveDeviceId)
      }
    }
  }, [effectiveActiveDeviceId, activeDeviceId, propsOnDeviceChange])

  const mainDeviceId = effectiveActiveDeviceId || activeDeviceId

  useEffect(() => {
    if (propsLiveReadings || !mainDeviceId) return
    let isMounted = true
    supabase
      .from('sensor_readings')
      .select('*')
      .eq('device_id', mainDeviceId)
      .order('created_at', { ascending: false })
      .limit(60)
      .then(({ data }) => {
        if (isMounted && data) {
          setInternalReadings(data)
        }
      })
    return () => { isMounted = false }
  }, [mainDeviceId, propsLiveReadings, supabase])

  const applySensorUpdate = (
    deviceId: string,
    reading?: SensorReading | null,
    result?: Partial<AirQualityResultWithReading> | null,
    payloadStatus?: string
  ) => {
    if (propsOnSensorUpdate) {
      propsOnSensorUpdate(deviceId, reading, result, payloadStatus)
      return
    }
    if (!deviceId) return

    if (reading) {
      setInternalReadings(prev => {
        if (prev.some(r => r.id && r.id === reading.id)) return prev
        return [reading, ...prev].slice(0, 120)
      })
    }

    const nowIso = new Date().toISOString()
    setInternalDevices(prev => prev.map(d => {
      if (d.id === deviceId) {
        return {
          ...d,
          is_active: payloadStatus === 'Nonaktif' ? false : true,
          last_seen_at: payloadStatus === 'Nonaktif' ? d.last_seen_at : (reading?.created_at || nowIso),
          sensor_pm25_status: payloadStatus === 'Bermasalah' ? 'Bermasalah' : (payloadStatus === 'Aktif' ? 'Aktif' : d.sensor_pm25_status),
          sensor_co_status: payloadStatus === 'Bermasalah' ? 'Bermasalah' : (payloadStatus === 'Aktif' ? 'Aktif' : d.sensor_co_status),
        }
      }
      return d
    }))

    setInternalResults(prev => {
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

    setInternalActiveId(curr => {
      if (!curr) return deviceId
      const currentHasData = liveResults.some(r => r.device_id === curr)
      return currentHasData ? curr : deviceId
    })
  }

  // Berlangganan fallback jika propsOnSensorUpdate tidak ada
  useEffect(() => {
    if (propsOnSensorUpdate) return
    const channel = supabase
      .channel('dashboard:realtime')
      .on('broadcast', { event: 'sensor_update' }, ({ payload }) => {
        if (!payload?.deviceId) return
        applySensorUpdate(payload.deviceId, payload.reading, payload.result, payload.status)
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sensor_readings' }, payload => {
        const newReading = payload.new as SensorReading
        if (!newReading?.device_id) return
        applySensorUpdate(newReading.device_id, newReading)
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'air_quality_results' }, async payload => {
        const newResult = payload.new as AirQualityResultWithReading
        const { data: reading } = await supabase
          .from('sensor_readings')
          .select('*')
          .eq('id', newResult.reading_id)
          .single()
        applySensorUpdate(newResult.device_id, reading as SensorReading, newResult)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'devices' }, payload => {
        if (payload.eventType === 'UPDATE') {
          const updated = payload.new as Device
          setInternalDevices(prev => prev.map(d => d.id === updated.id ? { ...d, ...updated } : d))
        } else if (payload.eventType === 'INSERT') {
          const newDev = payload.new as Device
          setInternalDevices(prev => prev.some(d => d.id === newDev.id) ? prev : [...prev, newDev])
        } else if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id: string }).id
          setInternalDevices(prev => prev.filter(d => d.id !== oldId))
        }
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [supabase, propsOnSensorUpdate])

  const handleDeviceChange = useCallback((newDeviceId: string) => {
    if (newDeviceId === mainDeviceId || isTransitioningData) return

    setIsTransitioningData(true)
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current)

    transitionTimerRef.current = setTimeout(() => {
      if (propsOnDeviceChange) {
        propsOnDeviceChange(newDeviceId)
      } else {
        setInternalActiveId(newDeviceId)
      }
      requestAnimationFrame(() => {
        setIsTransitioningData(false)
      })
    }, 180)
  }, [mainDeviceId, isTransitioningData, propsOnDeviceChange])

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current)
    }
  }, [])

  const mainData     = mainDeviceId ? latestPerDevice.get(mainDeviceId) : null
  const mainDevice   = (mainDeviceId ? liveDevices.find(d => d.id === mainDeviceId) : null) ?? (liveDevices[0] ?? null)
  const fallbackLocation: Location | null = mainDevice ? {
    id: mainDevice.location_id || mainDevice.id,
    name: mainDevice.name,
    latitude: null,
    longitude: null,
    created_at: mainDevice.created_at,
  } : (liveLocations[0] ?? null)
  const mainLocation = (mainDevice?.location_id ? liveLocations.find(l => l.id === mainDevice.location_id) : null) ?? fallbackLocation

  // Tampilan ketika perangkat belum didaftarkan sama sekali
  if (liveDevices.length === 0) {
    return (
      <div className="w-full bg-[#F7F5F2] min-h-screen flex flex-col relative overflow-hidden font-sans">
        <div className="absolute inset-0 pointer-events-none select-none z-0">
          <div
            className="absolute right-0 bottom-0 w-full h-[90%] md:w-[85%] bg-no-repeat bg-cover bg-[right_bottom]"
            style={{ backgroundImage: "url('/background.webp')", opacity: 0.55 }}
          />
          <div className="absolute inset-0 bg-[#F0EDE8]/30" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#F7F5F2] from-[8%] via-[#F7F5F2]/40 via-[40%] to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#F7F5F2] from-[12%] via-[#F7F5F2]/50 via-[50%] to-transparent" />
        </div>

        <div className="relative z-10 flex-1 max-w-[1280px] w-full mx-auto px-6 lg:px-10 flex flex-col justify-center items-start">
          <h1 className="text-[28px] md:text-[40px] lg:text-[48px] font-bold text-[#2A2A2A] leading-[1.15] tracking-tight max-w-2xl animate-fade-up" style={{ animationDelay: '100ms' }}>
            Data pemantauan belum tersedia.
          </h1>
          <p className="text-[15px] md:text-[17px] text-[#595959] leading-relaxed mt-4 md:mt-5 max-w-xl animate-fade-up" style={{ animationDelay: '200ms' }}>
            Sistem saat ini belum mendeteksi adanya sensor aktif atau aliran data kualitas udara.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full bg-[#F7F5F2] min-h-screen font-sans text-[#2A2A2A]">
      <WeatherHero
        data={mainData}
        location={mainLocation}
        device={mainDevice}
        isTransitioningData={isTransitioningData}
        initialAiData={initialAiData}
        initialProfile={initialProfile}
        initialPushSubscribed={initialPushSubscribed}
        onNavigateToRekomendasi={onNavigateToRekomendasi}
        ispuMode={currentIspuMode}
        onIspuModeChange={handleIspuModeChange}
        initialLastValidReadings={initialLastValidReadings}
        geoLocationSlot={
          <GeoLocationSection
            locations={liveLocations}
            devices={liveDevices}
            latestData={latestPerDevice}
            initialNearestSensor={initialNearestSensor}
            onNearestFound={handleDeviceChange}
          />
        }
      />

      <div className="max-w-[1280px] mx-auto px-6 lg:px-10">
        <section id="heatmap" className="h-[100dvh] py-8 md:py-10 lg:py-12 flex flex-col border-t border-[#E5E2DC]">
          <AnimateInView className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 shrink-0">
            <div>
              <p className="font-mono text-[12px] md:text-[13px] font-medium tracking-[0.2em] text-[#8C8C8C] uppercase mb-2">
                Peta Pemantauan
              </p>
              <p className="text-[15px] md:text-[17px] font-normal text-[#595959] leading-relaxed max-w-2xl">
                Kondisi kualitas udara pada titik-titik sensor aktif.
              </p>
            </div>
            <p className="font-mono text-[11px] md:text-[12px] font-medium text-[#8C8C8C] tracking-wider shrink-0">
              {liveDevices.filter(d => d.is_active).length} sensor aktif
            </p>
          </AnimateInView>

          <AnimateInView 
            className="w-full flex-1 min-h-0 border border-[#E5E2DC] overflow-hidden relative"
            style={{ borderRadius: '6px' }}
            delay="100ms"
          >
            <InteractiveMapWrapper
              locations={liveLocations}
              devices={liveDevices}
              latestData={latestPerDevice}
              onMarkerClick={handleDeviceChange}
              activeDeviceId={mainDeviceId}
              ispuMode={currentIspuMode}
              initialLastValidReadings={initialLastValidReadings}
            />
          </AnimateInView>
        </section>

        {mainDevice && (
          <section className="py-12 md:py-16 lg:py-20 border-t border-[#E5E2DC]">
            <AnimateInView>
              <TrendTabs
                history={liveResults.filter(h => h.device_id === mainDevice.id)}
                liveReadings={liveReadings.filter(r => r.device_id === mainDevice.id)}
                deviceId={mainDevice.id}
                ispuMode={currentIspuMode}
              />
            </AnimateInView>
          </section>
        )}
      </div>

      <div className="border-t border-[#E5E2DC] bg-[#F0EDE8]">
        <div className="max-w-[1280px] mx-auto px-6 lg:px-10 py-6 flex items-center justify-center relative">
          <span className="font-mono text-[11px] font-medium tracking-widest text-[#8C8C8C] uppercase">
            &copy; {new Date().getFullYear()} AirQ Monitor
          </span>
          {onNavigateToAuth ? (
            <button
              type="button"
              onClick={onNavigateToAuth}
              className="absolute left-6 lg:left-10 flex items-center focus:outline-none cursor-default"
              aria-label="Logo"
            >
              <Image src="/blogo.png" alt="Logo" width={20} height={20} className="object-contain" />
            </button>
          ) : (
            <div className="absolute left-6 lg:left-10 flex items-center">
              <Image src="/blogo.png" alt="Logo" width={20} height={20} className="object-contain" />
            </div>
          )}
        </div>
      </div>

      <BackToTopButton heroId="hero-section" />
    </div>
  )
}
