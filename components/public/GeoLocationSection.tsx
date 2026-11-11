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

export default function GeoLocationSection({ locations, devices, latestData, onNearestFound }: Props) {
  const [status, setStatus] = useState<GeoStatus>('loading')
  const [nearestSensor, setNearestSensor] = useState<{ location: Location; distance: number } | null>(null)

  const isMountedRef = useRef(true)
  const hasRequestedRef = useRef(false)

  const findNearest = useCallback((lat: number, lon: number) => {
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

    if (closest && minDist <= RADIUS_LIMIT_KM) {
      setNearestSensor({ location: closest, distance: minDist })
      setStatus('success')
      const dev = devices.find(d => d.location_id === (closest as Location).id)
      if (dev) onNearestFound(dev.id)
    } else {
      setStatus('no-sensor')
    }
  }, [devices, locations, onNearestFound])

  const requestLocation = useCallback(() => {
    setStatus('loading')

    if (typeof window === 'undefined' || !navigator.geolocation) {
      setStatus('error')
      return
    }

    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords: { latitude: lat, longitude: lon } }) => {
          findNearest(lat, lon)
        },
        () => {
          if (isMountedRef.current) setStatus('error')
        },
        { timeout: 8000, maximumAge: 0 }
      )
    } catch {
      if (isMountedRef.current) setStatus('error')
    }
  }, [findNearest])

  useEffect(() => {
    isMountedRef.current = true
    if (!hasRequestedRef.current) {
      hasRequestedRef.current = true
      requestLocation()
    }
    return () => {
      isMountedRef.current = false
    }
  }, [requestLocation])

  return (
    <div className="w-full min-h-[20px] flex items-center">
      {status === 'idle' && (
        <div className="w-full opacity-0" />
      )}
      
      {status === 'loading' && (
        <div className="flex items-center justify-between w-full text-[#595959]">
          <span className="font-mono text-[12px] md:text-[13px] font-normal tracking-wider">Mencari lokasi...</span>
          <Navigation className="h-4 w-4 text-[#8C8C8C]" />
        </div>
      )}

      {status === 'error' && (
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

      {status === 'no-sensor' && (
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

      {status === 'success' && nearestSensor && (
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
