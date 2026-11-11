"use client"

import { useState, useEffect, useRef, useCallback } from 'react'
import { Location, Device, AirQualityResultWithReading } from '@/types'
import { calculateDistance } from '@/lib/utils/haversine'
import { MapPin, Navigation, Info, LocateFixed } from 'lucide-react'

interface Props {
  locations: Location[]
  devices: Device[]
  latestData: Map<string, AirQualityResultWithReading>
  initialNearestSensor?: { location: Location; distance: number } | null
  onNearestFound: (deviceId: string) => void
}

const RADIUS_LIMIT_KM = 30.0

type GeoStatus = 'idle' | 'loading' | 'success' | 'error' | 'no-sensor'

interface GeoState {
  status: GeoStatus
  sensor: { location: Location; distance: number } | null
}

export default function GeoLocationSection({
  locations,
  devices,
  latestData,
  initialNearestSensor,
  onNearestFound,
}: Props) {
  const [state, setState] = useState<GeoState>(() => {
    if (initialNearestSensor) {
      return { status: 'success', sensor: initialNearestSensor }
    }
    return { status: 'loading', sensor: null }
  })
  const [isExiting, setIsExiting] = useState(false)
  const [hasTransitioned, setHasTransitioned] = useState(false)

  const isMountedRef = useRef(true)
  const hasRequestedRef = useRef(false)
  const requestIdRef = useRef(0)
  const animTimerRef = useRef<NodeJS.Timeout | null>(null)
  const delayTimerRef = useRef<NodeJS.Timeout | null>(null)
  const refreshTimerRef = useRef<NodeJS.Timeout | null>(null)
  const lastKnownSensorRef = useRef<{ location: Location; distance: number } | null>(
    initialNearestSensor ?? null
  )

  useEffect(() => {
    if (state.sensor) {
      lastKnownSensorRef.current = state.sensor
    }
  }, [state.sensor])

  const transitionTo = useCallback((nextState: GeoState) => {
    setIsExiting(true)
    setHasTransitioned(true)
    if (animTimerRef.current) clearTimeout(animTimerRef.current)

    animTimerRef.current = setTimeout(() => {
      if (!isMountedRef.current) return
      setState(nextState)
      setIsExiting(false)
    }, 150)
  }, [])

  const saveLocationPreferences = (devId: string, lat: number, lon: number) => {
    if (typeof document !== 'undefined') {
      document.cookie = `airq-nearest-device-id=${devId}; path=/; max-age=31536000; SameSite=Lax`
      document.cookie = `airq-user-lat=${lat}; path=/; max-age=31536000; SameSite=Lax`
      document.cookie = `airq-user-lon=${lon}; path=/; max-age=31536000; SameSite=Lax`
      localStorage.setItem('airq-nearest-device-id', devId)
      localStorage.setItem('airq-user-lat', String(lat))
      localStorage.setItem('airq-user-lon', String(lon))
    }
  }

  const findNearest = useCallback((lat: number, lon: number, isInitial = false, startTime = Date.now()) => {
    if (!isMountedRef.current) return

    const validLocIds = new Set(
      devices.filter(d => d.location_id).map(d => d.location_id)
    )
    let closest: Location | null = null
    let minDist = Infinity

    locations.forEach(loc => {
      if (loc.latitude && loc.longitude && validLocIds.has(loc.id)) {
        const d = calculateDistance(lat, lon, loc.latitude, loc.longitude)
        if (d < minDist) {
          minDist = d
          closest = loc
        }
      }
    })

    const elapsed = Date.now() - startTime
    const minDelay = isInitial ? 0 : 350
    const delay = Math.max(0, minDelay - elapsed)

    if (delayTimerRef.current) clearTimeout(delayTimerRef.current)
    delayTimerRef.current = setTimeout(() => {
      if (!isMountedRef.current) return

      if (closest && minDist <= RADIUS_LIMIT_KM) {
        const dev = devices.find(d => d.location_id === (closest as Location).id)
        if (dev) {
          saveLocationPreferences(dev.id, lat, lon)
          onNearestFound(dev.id)
        }

        if (state.status === 'success' && state.sensor?.location.id === closest.id) {
          setState({
            status: 'success',
            sensor: { location: closest, distance: minDist },
          })
          return
        }

        transitionTo({
          status: 'success',
          sensor: { location: closest, distance: minDist },
        })
      } else {
        transitionTo({ status: 'no-sensor', sensor: null })
      }
    }, delay)
  }, [devices, locations, onNearestFound, state.sensor?.location.id, state.status, transitionTo])

  const requestLocation = useCallback((isInitial = false) => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      transitionTo({ status: 'error', sensor: null })
      return
    }

    const currentReqId = ++requestIdRef.current
    const startTime = Date.now()

    if (!isInitial) {
      transitionTo({ status: 'loading', sensor: null })
    }

    const knownSensor = state.sensor || lastKnownSensorRef.current

    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)

    // Jeda transisi visual cepat (~350ms): animasi spawn "Mencari lokasi..." tampil mulus
    // lalu kembali menampilkan sensor terdekat tanpa menunggu lambatnya GPS browser/OS
    if (!isInitial && knownSensor) {
      refreshTimerRef.current = setTimeout(() => {
        if (!isMountedRef.current || currentReqId !== requestIdRef.current) return
        transitionTo({
          status: 'success',
          sensor: knownSensor,
        })
      }, 350)
    }

    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords: { latitude: lat, longitude: lon } }) => {
          if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
          if (!isMountedRef.current || currentReqId !== requestIdRef.current) return
          findNearest(lat, lon, isInitial, startTime)
        },
        () => {
          if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
          if (!isMountedRef.current || currentReqId !== requestIdRef.current) return

          if (knownSensor) {
            transitionTo({
              status: 'success',
              sensor: knownSensor,
            })
            return
          }

          const elapsed = Date.now() - startTime
          const minDelay = isInitial ? 0 : 350
          const delay = Math.max(0, minDelay - elapsed)

          if (delayTimerRef.current) clearTimeout(delayTimerRef.current)
          delayTimerRef.current = setTimeout(() => {
            if (!isMountedRef.current || currentReqId !== requestIdRef.current) return
            transitionTo({ status: 'error', sensor: null })
          }, delay)
        },
        { enableHighAccuracy: false, timeout: 2500, maximumAge: 300000 }
      )
    } catch {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
      if (isMountedRef.current && currentReqId === requestIdRef.current) {
        if (knownSensor) {
          transitionTo({
            status: 'success',
            sensor: knownSensor,
          })
        } else {
          transitionTo({ status: 'error', sensor: null })
        }
      }
    }
  }, [findNearest, state.sensor, transitionTo])

  useEffect(() => {
    isMountedRef.current = true
    if (!hasRequestedRef.current) {
      hasRequestedRef.current = true
      if (!initialNearestSensor) {
        requestLocation(true)
      } else if (typeof window !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          ({ coords: { latitude: lat, longitude: lon } }) => {
            if (isMountedRef.current) findNearest(lat, lon, true)
          },
          () => {},
          { timeout: 8000, maximumAge: 60000 }
        )
      }
    }
    return () => {
      isMountedRef.current = false
      if (animTimerRef.current) clearTimeout(animTimerRef.current)
      if (delayTimerRef.current) clearTimeout(delayTimerRef.current)
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
    }
  }, [findNearest, initialNearestSensor, requestLocation])

  const motionClass = isExiting
    ? 'animate-fade-out'
    : (hasTransitioned ? 'animate-spawn-up' : '')

  return (
    <div className="w-full min-h-[20px] flex items-center overflow-hidden">
      {state.status === 'idle' && (
        <div className="w-full opacity-0" />
      )}
      
      {state.status === 'loading' && (
        <div
          key="loading"
          className={`flex items-center justify-between w-full text-[#595959] ${motionClass}`}
        >
          <span className="font-mono text-[12px] md:text-[13px] font-normal tracking-wider">Mencari lokasi...</span>
          <Navigation className="h-4 w-4 text-[#8C8C8C]" />
        </div>
      )}

      {state.status === 'error' && (
        <div
          key="error"
          className={`flex items-center justify-between w-full ${motionClass}`}
        >
          <span className="font-mono text-[12px] md:text-[13px] font-normal tracking-wider text-[#595959]">Lokasi belum diaktifkan</span>
          <button
            onClick={() => requestLocation(false)}
            className="relative group inline-flex items-center font-mono text-[12px] md:text-[13px] font-semibold tracking-wider text-[#2A2A2A] hover:text-[#595959] transition-colors duration-300 whitespace-nowrap"
          >
            <span>Gunakan lokasi saya</span>
            <span className="absolute left-0 -bottom-0.5 w-full h-[1px] bg-[#595959] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out" />
          </button>
        </div>
      )}

      {state.status === 'no-sensor' && (
        <div
          key="no-sensor"
          className={`flex items-center justify-between w-full ${motionClass}`}
        >
          <div className="flex items-center gap-3">
            <Info className="h-4 w-4 text-[#595959]" />
            <span className="font-mono text-[12px] md:text-[13px] font-normal tracking-wider text-[#595959]">Tidak ada sensor di sekitar Anda</span>
          </div>
          <button
            onClick={() => document.getElementById('heatmap')?.scrollIntoView({ behavior: 'smooth' })}
            className="relative group inline-flex items-center font-mono text-[12px] md:text-[13px] font-semibold tracking-wider text-[#2A2A2A] hover:text-[#595959] transition-colors duration-300 whitespace-nowrap"
          >
            <span>Lihat peta pemantauan</span>
            <span className="absolute left-0 -bottom-0.5 w-full h-[1px] bg-[#595959] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out" />
          </button>
        </div>
      )}

      {state.status === 'success' && state.sensor && (
        <div
          key={`success-${state.sensor.location.id}`}
          className={`flex items-center justify-between w-full ${motionClass}`}
        >
          <div className="flex items-center gap-2.5">
            <MapPin className="h-4 w-4 text-[#8C8C8C] shrink-0" />
            <span className="font-mono text-[12px] md:text-[13px] font-medium tracking-wider text-[#2A2A2A] truncate max-w-[180px] md:max-w-none">
              {state.sensor.location.name}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-[12px] md:text-[13px] font-normal text-[#8C8C8C] shrink-0">
              {state.sensor.distance.toFixed(1)} km
            </span>
            <button
              onClick={() => requestLocation(false)}
              className="text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors duration-200"
              title="Perbarui lokasi"
            >
              <LocateFixed className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
