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

const RADIUS_LIMIT_KM = 5.0

type GeoStatus = 'idle' | 'loading' | 'success' | 'error' | 'no-sensor'

export default function GeoLocationSection({ locations, devices, latestData, onNearestFound }: Props) {
  const [displayedStatus, setDisplayedStatus] = useState<GeoStatus>('loading')
  const [nearestSensor, setNearest] = useState<{ location: Location; distance: number } | null>(null)
  const [isTransitioning, setIsTransitioning] = useState(false)
  const transitionTimerRef = useRef<NodeJS.Timeout | null>(null)

  const hasRequestedRef = useRef(false)

  const updateStatus = useCallback((newStatus: GeoStatus, newSensor?: { location: Location; distance: number } | null) => {
    setDisplayedStatus(prev => {
      if (prev === newStatus) {
        if (newSensor !== undefined) setNearest(newSensor)
        return prev
      }
      setIsTransitioning(true)
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current)

      transitionTimerRef.current = setTimeout(() => {
        if (newSensor !== undefined) setNearest(newSensor)
        setDisplayedStatus(newStatus)
        requestAnimationFrame(() => {
          setIsTransitioning(false)
        })
      }, 180)
      return prev
    })
  }, [])

  const findNearest = useCallback((lat: number, lon: number) => {
    const activeLocIds = new Set(
      devices.filter(d => d.is_active && latestData.has(d.id)).map(d => d.location_id)
    )
    let closest: Location | null = null
    let minDist = Infinity
    locations.forEach(loc => {
      if (loc.latitude && loc.longitude && activeLocIds.has(loc.id)) {
        const d = calculateDistance(lat, lon, loc.latitude, loc.longitude)
        if (d < minDist) { minDist = d; closest = loc }
      }
    })
    if (closest && minDist <= RADIUS_LIMIT_KM) {
      updateStatus('success', { location: closest, distance: minDist })
      const dev = devices.find(d => d.location_id === (closest as Location).id)
      if (dev) onNearestFound(dev.id)
    } else {
      updateStatus('no-sensor')
    }
  }, [devices, latestData, locations, onNearestFound, updateStatus])

  const requestLocation = useCallback(() => {
    updateStatus('loading')

    if (typeof window === 'undefined' || !navigator.geolocation) {
      updateStatus('error')
      return
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude: lat, longitude: lon } }) => {
        findNearest(lat, lon)
      },
      () => {
        updateStatus('error')
      },
      { timeout: 8000 }
    )
  }, [findNearest, updateStatus])

  useEffect(() => {
    if (!hasRequestedRef.current) {
      hasRequestedRef.current = true
      requestLocation()
    }
    return () => {
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current)
    }
  }, [requestLocation])

  // Render UI berdasarkan status lokasi

  return (
    <div className={`w-full min-h-[20px] flex items-center transition-all duration-200 ease-out ${
      isTransitioning ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
    }`}>
      {displayedStatus === 'idle' && (
        <div className="w-full opacity-0" />
      )}
      
      {displayedStatus === 'loading' && (
        <div className="flex items-center justify-between w-full text-[#595959]">
          <span className="font-mono text-[12px] md:text-[13px] font-normal tracking-wider">Mencari lokasi...</span>
          <Navigation className="h-4 w-4 text-[#8C8C8C]" />
        </div>
      )}

      {displayedStatus === 'error' && (
        <div className="flex items-center justify-between w-full">
          <span className="font-mono text-[12px] md:text-[13px] font-normal tracking-wider text-[#595959]">Lokasi belum diaktifkan</span>
          <button
            onClick={requestLocation}
            className="relative group inline-flex items-center font-mono text-[12px] md:text-[13px] font-semibold tracking-wider text-[#2A2A2A] hover:text-[#595959] transition-colors duration-300 whitespace-nowrap"
          >
            <span>Gunakan lokasi saya</span>
            <span className="absolute left-0 -bottom-0.5 w-full h-[1px] bg-[#595959] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out" />
          </button>
        </div>
      )}

      {displayedStatus === 'no-sensor' && (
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

      {displayedStatus === 'success' && nearestSensor && (
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-2.5">
            <MapPin className="h-4 w-4 text-[#8C8C8C] shrink-0" />
            <span className="font-mono text-[12px] md:text-[13px] font-medium tracking-wider text-[#2A2A2A] truncate max-w-[180px] md:max-w-none">
              {nearestSensor.location.name}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-[12px] md:text-[13px] font-normal text-[#8C8C8C] shrink-0">
              {nearestSensor.distance.toFixed(1)} km
            </span>
            <button
              onClick={requestLocation}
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
