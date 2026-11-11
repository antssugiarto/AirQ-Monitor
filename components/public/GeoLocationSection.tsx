"use client"

import { useState, useEffect, useRef, useCallback } from 'react'
import { Location, Device, AirQualityResultWithReading } from '@/types'
import { calculateDistance } from '@/lib/utils/haversine'
import { MapPin, Navigation, Info, LocateFixed } from 'lucide-react'

interface Props {
  locations: Location[]
  devices: Device[]
  latestData: Map<string, AirQualityResultWithReading>
  onNearestFound: (deviceId: string) => void
}

const RADIUS_LIMIT_KM = 30.0

type GeoStatus = 'idle' | 'loading' | 'success' | 'error' | 'no-sensor'

interface GeoState {
  status: GeoStatus
  sensor: { location: Location; distance: number } | null
}

export default function GeoLocationSection({ locations, devices, latestData, onNearestFound }: Props) {
  const [state, setState] = useState<GeoState>({ status: 'loading', sensor: null })
  const [isTransitioning, setIsTransitioning] = useState(false)

  const isMountedRef = useRef(true)
  const hasRequestedRef = useRef(false)
  const requestIdRef = useRef(0)
  const transitionTimerRef = useRef<NodeJS.Timeout | null>(null)
  const delayTimerRef = useRef<NodeJS.Timeout | null>(null)

  const transitionTo = useCallback((nextState: GeoState) => {
    setIsTransitioning(true)
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current)

    transitionTimerRef.current = setTimeout(() => {
      if (!isMountedRef.current) return
      setState(nextState)
      requestAnimationFrame(() => {
        if (!isMountedRef.current) return
        setIsTransitioning(false)
      })
    }, 150)
  }, [])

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

    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords: { latitude: lat, longitude: lon } }) => {
          if (!isMountedRef.current || currentReqId !== requestIdRef.current) return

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
          const minDelay = isInitial ? 200 : 400
          const delay = Math.max(0, minDelay - elapsed)

          if (delayTimerRef.current) clearTimeout(delayTimerRef.current)
          delayTimerRef.current = setTimeout(() => {
            if (!isMountedRef.current || currentReqId !== requestIdRef.current) return

            if (closest && minDist <= RADIUS_LIMIT_KM) {
              transitionTo({
                status: 'success',
                sensor: { location: closest, distance: minDist }
              })
              const dev = devices.find(d => d.location_id === (closest as Location).id)
              if (dev) onNearestFound(dev.id)
            } else {
              transitionTo({ status: 'no-sensor', sensor: null })
            }
          }, delay)
        },
        () => {
          if (!isMountedRef.current || currentReqId !== requestIdRef.current) return
          const elapsed = Date.now() - startTime
          const minDelay = isInitial ? 200 : 400
          const delay = Math.max(0, minDelay - elapsed)

          if (delayTimerRef.current) clearTimeout(delayTimerRef.current)
          delayTimerRef.current = setTimeout(() => {
            if (!isMountedRef.current || currentReqId !== requestIdRef.current) return
            transitionTo({ status: 'error', sensor: null })
          }, delay)
        },
        { timeout: 8000, maximumAge: 0 }
      )
    } catch {
      if (isMountedRef.current && currentReqId === requestIdRef.current) {
        transitionTo({ status: 'error', sensor: null })
      }
    }
  }, [devices, locations, onNearestFound, transitionTo])

  useEffect(() => {
    isMountedRef.current = true
    if (!hasRequestedRef.current) {
      hasRequestedRef.current = true
      requestLocation(true)
    }
    return () => {
      isMountedRef.current = false
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current)
      if (delayTimerRef.current) clearTimeout(delayTimerRef.current)
    }
  }, [requestLocation])

  return (
    <div className={`w-full min-h-[20px] flex items-center transition-all duration-200 ease-out ${
      isTransitioning ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
    }`}>
      {state.status === 'idle' && (
        <div className="w-full opacity-0" />
      )}
      
      {state.status === 'loading' && (
        <div className="flex items-center justify-between w-full text-[#595959]">
          <span className="font-mono text-[12px] md:text-[13px] font-normal tracking-wider">Mencari lokasi...</span>
          <Navigation className="h-4 w-4 text-[#8C8C8C]" />
        </div>
      )}

      {state.status === 'error' && (
        <div className="flex items-center justify-between w-full">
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
        <div className="flex items-center justify-between w-full">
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
        <div className="flex items-center justify-between w-full">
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
