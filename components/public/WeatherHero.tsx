"use client"

import { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect
import Link from 'next/link'
import { Location, Device, AirQualityResultWithReading, IspuMode, AirQualityStatus } from '@/types'
import { evaluateAirQuality } from '@/lib/fuzzy'
import { getStatusColorHex } from '@/lib/utils/colors'
import { getDeviceOperationalStatus } from '@/lib/utils/deviceStatus'
import { ACTIVITY_RECOMMENDATIONS, profiles, Profile } from '@/lib/constants/recommendations'
import { useIsClient } from '@/lib/utils'
import SmoothHeight from './SmoothHeight'
import PushNotifButton from './PushNotifButton'

interface Props {
  data: AirQualityResultWithReading | null
  location: Location | null
  device: Device | null
  geoLocationSlot?: React.ReactNode
  onNavigateToRekomendasi?: () => void
  isTransitioningData?: boolean
  initialAiData?: Record<string, { narrative?: string; recommendations?: Record<string, string[]> | null; protocols?: Record<string, Array<{ title: string; desc: string }>> | null }>
  initialProfile?: Profile
  initialPushSubscribed?: boolean
  ispuMode?: IspuMode
  onIspuModeChange?: (mode: IspuMode) => void
  initialLastValidReadings?: Record<string, { deviceId: string; fuzzyScore: number; status: string; pm25: number; co: number; timestamp: string | null }>
}

function formatWibTime(timestamp?: string | null): string | null {
  if (!timestamp) return null
  const d = new Date(timestamp)
  if (isNaN(d.getTime())) return null
  const utc = d.getTime() + (d.getTimezoneOffset() * 60000)
  const wibDate = new Date(utc + (3600000 * 7))
  const hours = String(wibDate.getHours()).padStart(2, '0')
  const minutes = String(wibDate.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

function IspuModeTabs({
  mode,
  onChange,
  isClient,
}: {
  mode: IspuMode
  onChange: (m: IspuMode) => void
  isClient: boolean
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [lineStyle, setLineStyle] = useState({ left: 0, width: 0 })

  const update = () => {
    if (containerRef.current && isClient) {
      const activeBtn = containerRef.current.querySelector('[data-active="true"]') as HTMLButtonElement
      if (activeBtn) {
        const pr = window.innerWidth >= 1024 ? 16 : 12
        setLineStyle({
          left: activeBtn.offsetLeft,
          width: Math.max(0, activeBtn.offsetWidth - pr),
        })
      }
    }
  }

  useIsomorphicLayoutEffect(() => {
    update()
  }, [mode, isClient])

  useEffect(() => {
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
    }
  }, [isClient])

  return (
    <div className="flex items-end gap-0 relative z-20" ref={containerRef}>
      <div
        className={`absolute bottom-0 h-[1px] bg-[#2A2A2A] transition-all duration-300 ease-out z-10 pointer-events-none ${
          !isClient || lineStyle.width === 0 ? 'opacity-0' : 'opacity-100'
        }`}
        style={{ left: `${lineStyle.left}px`, width: `${lineStyle.width}px` }}
      />
      {[
        { id: 'realtime' as const, label: 'Waktu nyata' },
        { id: 'regulatory' as const, label: 'Regulasi' },
      ].map(m => (
        <button
          key={m.id}
          type="button"
          data-active={mode === m.id}
          onClick={() => onChange(m.id)}
          className={`group relative z-20 font-mono text-[11px] lg:text-[12px] tracking-[0.1em] uppercase pb-[5px] pr-3 lg:pr-4 transition-colors duration-200 cursor-pointer ${
            mode === m.id
              ? 'text-[#2A2A2A] font-semibold'
              : 'text-[#8C8C8C] font-medium hover:text-[#6B6560]'
          }`}
        >
          {m.label}
          <span
            className={`absolute left-0 bottom-0 w-[calc(100%-12px)] lg:w-[calc(100%-16px)] h-[1px] bg-[#8C8C8C] origin-left transition-all duration-300 ease-out ${
              mode !== m.id
                ? 'scale-x-0 group-hover:scale-x-100 opacity-100'
                : 'scale-x-100 opacity-0'
            }`}
          />
        </button>
      ))}
    </div>
  )
}

// Hero section utama beranda publik dengan tampilan editorial
export default function WeatherHero({
  data,
  location,
  device,
  geoLocationSlot,
  onNavigateToRekomendasi,
  isTransitioningData = false,
  initialAiData,
  initialProfile = 'general',
  initialPushSubscribed,
  ispuMode: propsIspuMode,
  onIspuModeChange,
  initialLastValidReadings,
}: Props) {
  const isClient = useIsClient()
  const [profile, setProfile] = useState<Profile>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('airq-profile') as Profile
      if (saved && profiles.some(p => p.id === saved)) return saved
    }
    return initialProfile
  })
  const [indicatorStyle, setIndicatorStyle] = useState({ left: 0, width: 0 })
  const tabsRef = useRef<HTMLDivElement>(null)

  // Cache rekomendasi AI per kondisi aktif (client-side, tidak direset antar render)
  const [aiDataCache, setAiDataCache] = useState<Record<string, Record<string, string[]>>>(() => {
    const map: Record<string, Record<string, string[]>> = {}
    if (initialAiData) {
      for (const [k, v] of Object.entries(initialAiData)) {
        if (v?.recommendations) map[k] = v.recommendations
      }
    }
    return map
  })
  // Mencegah fetch ulang untuk kondisi yang sudah pernah di-fetch
  const fetchedKeysRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('airq-profile') as Profile
      if (saved && profiles.some(p => p.id === saved)) {
        document.cookie = `airq-profile=${saved}; path=/; max-age=31536000; SameSite=Lax`
      } else if (initialProfile) {
        document.cookie = `airq-profile=${initialProfile}; path=/; max-age=31536000; SameSite=Lax`
        localStorage.setItem('airq-profile', initialProfile)
      }

      const savedMode = localStorage.getItem('airq-ispu-mode') as IspuMode
      if (savedMode === 'realtime' || savedMode === 'regulatory') {
        document.cookie = `airq-ispu-mode=${savedMode}; path=/; max-age=31536000; SameSite=Lax`
      } else if (propsIspuMode) {
        document.cookie = `airq-ispu-mode=${propsIspuMode}; path=/; max-age=31536000; SameSite=Lax`
        localStorage.setItem('airq-ispu-mode', propsIspuMode)
      }
    }
  }, [initialProfile, propsIspuMode])

  // Fallback data dan lokasi agar UI tidak macet
  const effectiveData = data ?? (device ? {
    id: null,
    device_id: device.id,
    status: 'Mengumpulkan data' as AirQualityStatus,
    fuzzy_score: 0,
    dominant_pollutant: null,
    sensor_readings: null,
    created_at: null,
  } : null)

  const effectiveLocation: Location | null = location ?? (device ? {
    id: device.location_id || device.id,
    name: device.name,
    latitude: null,
    longitude: null,
    created_at: device.created_at,
  } : null)

  // Mode perhitungan ISPU: Waktu nyata (live 5s) atau Regulasi (1 jam)
  const [internalMode, setInternalMode] = useState<IspuMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('airq-ispu-mode') as IspuMode
      if (saved === 'realtime' || saved === 'regulatory') return saved
    }
    return propsIspuMode || 'realtime'
  })

  // Sinkronkan internalMode jika propsIspuMode berubah dari luar
  useEffect(() => {
    if (propsIspuMode && propsIspuMode !== internalMode) {
      setInternalMode(propsIspuMode)
    }
  }, [propsIspuMode])

  const ispuMode = internalMode

  const handleModeChange = (newMode: IspuMode) => {
    if (newMode === ispuMode) return
    setInternalMode(newMode)
    if (onIspuModeChange) {
      onIspuModeChange(newMode)
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem('airq-ispu-mode', newMode)
      document.cookie = `airq-ispu-mode=${newMode}; path=/; max-age=31536000; SameSite=Lax`
    }
  }

  const [tick, setTick] = useState(0)
  useEffect(() => {
    const checkOffline = () => {
      fetch('/api/check-devices').catch(() => {})
    }
    checkOffline()
    const timer = setInterval(() => {
      setTick(t => t + 1)
      checkOffline()
    }, 3000)
    return () => clearInterval(timer)
  }, [])

  const sensorReadings = effectiveData?.sensor_readings
  const hasSensors = sensorReadings?.pm25 != null && sensorReadings?.co != null
  const sensorTimestamp = sensorReadings?.created_at || device?.last_seen_at || effectiveData?.created_at || null

  const deviceOperationalStatus = useMemo(() => {
    return getDeviceOperationalStatus(device, sensorReadings?.created_at || sensorTimestamp)
  }, [device, sensorReadings?.created_at, sensorTimestamp, tick])

  const isAbnormal = deviceOperationalStatus !== 'Aktif'

  // Sensor dianggap bermasalah jika statusnya Bermasalah atau angka pembacaan melampaui batas wajar
  const isSensorProblematic = deviceOperationalStatus === 'Bermasalah' ||
    device?.sensor_pm25_status === 'Bermasalah' ||
    device?.sensor_co_status === 'Bermasalah' ||
    (hasSensors && (
      Number(sensorReadings.pm25) <= 0 || Number(sensorReadings.pm25) > 2000 ||
      Number(sensorReadings.co) <= 0   || Number(sensorReadings.co) > 200000
    ))

  const isReadingValid = !isAbnormal && hasSensors &&
    Number(sensorReadings.pm25) > 0 && Number(sensorReadings.pm25) <= 2000 &&
    Number(sensorReadings.co) > 0   && Number(sensorReadings.co) <= 200000

  const currentFuzzy = useMemo(() => {
    if (!isReadingValid) return null
    return evaluateAirQuality(Number(sensorReadings.pm25), Number(sensorReadings.co))
  }, [isReadingValid, sensorReadings?.pm25, sensorReadings?.co])

  // Simpan nilai valid terakhir per perangkat agar saat sensor bermasalah atau nonaktif,
  // sistem tetap menampilkan nilai terakhir saat normal (termasuk saat refresh atau ganti perangkat).
  const lastValidMapRef = useRef<Record<string, {
    fuzzyScore: number
    status: AirQualityStatus
    pm25: number
    co: number
    timestamp: string | null
  }>>({})

  // Seed dari data SSR (initialLastValidReadings) jika belum ada di ref
  if (device?.id && initialLastValidReadings?.[device.id] && !lastValidMapRef.current[device.id]) {
    const seed = initialLastValidReadings[device.id]
    lastValidMapRef.current[device.id] = {
      fuzzyScore: seed.fuzzyScore,
      status: seed.status as AirQualityStatus,
      pm25: seed.pm25,
      co: seed.co,
      timestamp: seed.timestamp,
    }
  }

  if (isReadingValid && currentFuzzy && device?.id) {
    const currentRefTime = lastValidMapRef.current[device.id]?.timestamp
      ? new Date(lastValidMapRef.current[device.id].timestamp!).getTime()
      : 0
    const incomingTime = sensorTimestamp ? new Date(sensorTimestamp).getTime() : 0

    if (incomingTime >= currentRefTime) {
      lastValidMapRef.current[device.id] = {
        fuzzyScore: currentFuzzy.score,
        status: currentFuzzy.status as AirQualityStatus,
        pm25: Number(sensorReadings.pm25),
        co: Number(sensorReadings.co),
        timestamp: sensorTimestamp || null,
      }
    }
  } else if (device?.id && !lastValidMapRef.current[device.id] && effectiveData && effectiveData.fuzzy_score > 0 && effectiveData.status !== 'Mengumpulkan data') {
    lastValidMapRef.current[device.id] = {
      fuzzyScore: effectiveData.fuzzy_score,
      status: effectiveData.status,
      pm25: hasSensors && Number(sensorReadings.pm25) > 0 ? Number(sensorReadings.pm25) : 0,
      co: hasSensors && Number(sensorReadings.co) > 0 ? Number(sensorReadings.co) : 0,
      timestamp: sensorTimestamp || null,
    }
  }

  const currentLastValid = device?.id ? lastValidMapRef.current[device.id] : null
  const lastValidIsNewer = !!(
    currentLastValid?.timestamp &&
    sensorTimestamp &&
    new Date(currentLastValid.timestamp).getTime() > new Date(sensorTimestamp).getTime()
  )

  const activeFuzzyScore = ispuMode === 'realtime'
    ? (isAbnormal || lastValidIsNewer
        ? (currentLastValid?.fuzzyScore ?? (effectiveData?.fuzzy_score ?? 0))
        : (currentFuzzy?.score ?? currentLastValid?.fuzzyScore ?? (effectiveData?.fuzzy_score ?? 0)))
    : (effectiveData?.fuzzy_score ?? 0)

  const activeStatus = ispuMode === 'realtime'
    ? (isAbnormal || lastValidIsNewer
        ? (currentLastValid?.status ?? (effectiveData?.status ?? 'Mengumpulkan data'))
        : ((currentFuzzy?.status as AirQualityStatus) ?? currentLastValid?.status ?? (effectiveData?.status ?? 'Mengumpulkan data')))
    : (effectiveData?.status ?? 'Mengumpulkan data')

  const regulatoryAiRecs = useMemo(() => {
    const getRecs = (key?: string | null) => {
      if (!key) return null
      return aiDataCache[key] || initialAiData?.[key]?.recommendations || null
    }

    if (effectiveData?.id) {
      const r = getRecs(effectiveData.id)
      if (r) return r
    }
    if (effectiveData?.device_id) {
      const r = getRecs(effectiveData.device_id)
      if (r) return r
    }
    if (device?.id) {
      const r = getRecs(device.id)
      if (r) return r
    }
    return null
  }, [aiDataCache, initialAiData, effectiveData?.id, effectiveData?.device_id, device?.id])

  const lastValidConditionKey = (currentLastValid && device?.id)
    ? `rt_${device.id}_${currentLastValid.status}_${Math.floor(currentLastValid.fuzzyScore / 10) * 10}`
    : null

  const conditionKey = ispuMode === 'realtime'
    ? (((isAbnormal || lastValidIsNewer) && lastValidConditionKey)
        ? lastValidConditionKey
        : `rt_${effectiveData?.device_id || 'dev'}_${activeStatus}_${Math.floor((activeFuzzyScore ?? 0) / 10) * 10}`)
    : `reg_${effectiveData?.id || effectiveData?.device_id || 'dev'}_${effectiveData?.status || 'nodata'}`

  const hasCachedRecs = ispuMode === 'realtime'
    ? ((isAbnormal || lastValidIsNewer)
        ? !!(lastValidConditionKey && aiDataCache[lastValidConditionKey]) || !!(device?.id && initialAiData?.[device.id])
        : !!(aiDataCache[conditionKey] ?? (lastValidConditionKey ? aiDataCache[lastValidConditionKey] : null)))
    : (!!regulatoryAiRecs || !!aiDataCache[conditionKey])

  const canFetchAi = !isAbnormal && (
    ispuMode === 'realtime'
      ? (!!effectiveData?.device_id && activeStatus !== 'Mengumpulkan data')
      : (!!effectiveData?.id && effectiveData.status !== 'Mengumpulkan data')
  )

  const [fetchingKeys, setFetchingKeys] = useState<Record<string, boolean>>({})

  const isFetchingRecs = canFetchAi && !hasCachedRecs && (
    fetchingKeys[conditionKey] ?? true
  )

  useEffect(() => {
    if (!canFetchAi || hasCachedRecs) return
    if (fetchedKeysRef.current.has(conditionKey)) return

    fetchedKeysRef.current.add(conditionKey)
    setFetchingKeys(prev => ({ ...prev, [conditionKey]: true }))

    const params = new URLSearchParams()
    if (ispuMode === 'realtime') {
      params.set('deviceId', effectiveData!.device_id!)
      params.set('status', activeStatus)
      params.set('score', String(Math.round(activeFuzzyScore ?? 0)))
      if (sensorReadings?.pm25 != null) params.set('pm25', String(sensorReadings.pm25))
      if (sensorReadings?.co != null) params.set('co', String(sensorReadings.co))
    } else {
      if (effectiveData?.id) params.set('resultId', effectiveData.id)
      params.set('deviceId', effectiveData!.device_id!)
    }

    fetch(`/api/ai-recommendation?${params.toString()}`)
      .then(async res => {
        if (!res.ok) return null
        const ct = res.headers.get('content-type')
        if (!ct?.includes('application/json')) return null
        return res.json().catch(() => null)
      })
      .then(json => {
        if (json?.success && json?.data?.recommendations) {
          setAiDataCache(prev => ({
            ...prev,
            [conditionKey]: json.data.recommendations,
            ...(device?.id ? { [device.id]: json.data.recommendations } : {}),
            ...(effectiveData?.device_id ? { [effectiveData.device_id]: json.data.recommendations } : {}),
          }))
        } else {
          fetchedKeysRef.current.delete(conditionKey)
        }
      })
      .catch(() => {
        fetchedKeysRef.current.delete(conditionKey)
      })
      .finally(() => {
        setFetchingKeys(prev => {
          const next = { ...prev }
          delete next[conditionKey]
          return next
        })
      })
  }, [conditionKey, canFetchAi, hasCachedRecs, activeStatus, ispuMode, activeFuzzyScore, effectiveData, sensorReadings?.pm25, sensorReadings?.co])

  useEffect(() => {
    const updateIndicator = () => {
      if (tabsRef.current && isClient) {
        const activeTab = tabsRef.current.querySelector('[data-active="true"]') as HTMLButtonElement
        if (activeTab) {
          setIndicatorStyle({
            left: activeTab.offsetLeft,
            width: activeTab.offsetWidth - 16,
          })
        }
      }
    }

    const timeout = setTimeout(updateIndicator, 50)
    window.addEventListener('resize', updateIndicator)

    return () => {
      clearTimeout(timeout)
      window.removeEventListener('resize', updateIndicator)
    }
  }, [profile, isClient])

  const handleProfileChange = (val: string | null) => {
    if (!val) return
    const p = val as Profile
    setProfile(p)
    if (typeof window !== 'undefined') {
      localStorage.setItem('airq-profile', p)
      document.cookie = `airq-profile=${p}; path=/; max-age=31536000; SameSite=Lax`
    }
  }

  // Loading skeleton hanya jika data perangkat atau lokasi belum siap sama sekali
  if (!effectiveData || !effectiveLocation) {
    return (
      <div className="w-full bg-[#F7F5F2]">
        <div className="px-6 lg:px-10 py-5 flex items-center">
          <div className="animate-pulse h-4 w-48 bg-[#E5E2DC] rounded" />
        </div>
        <div className="max-w-[1280px] mx-auto px-6 lg:px-10 py-16 md:py-24">
          <div className="animate-pulse space-y-4">
            <div className="h-4 w-48 bg-[#E5E2DC] rounded" />
            <div className="h-32 w-64 bg-[#E5E2DC] rounded" />
            <div className="h-5 w-32 bg-[#E5E2DC] rounded" />
          </div>
        </div>
      </div>
    )
  }

  const activeAiRecs = ispuMode === 'realtime'
    ? (((isAbnormal || lastValidIsNewer) && lastValidConditionKey ? aiDataCache[lastValidConditionKey] : null)
        ?? aiDataCache[conditionKey]
        ?? (device?.id ? (initialAiData?.[device.id]?.recommendations ?? null) : null)
        ?? null)
    : (regulatoryAiRecs
        ?? aiDataCache[conditionKey]
        ?? null)
  const recs = (activeAiRecs && activeAiRecs[profile])
    ? activeAiRecs[profile]
    : (ACTIVITY_RECOMMENDATIONS[activeStatus]?.[profile] ?? [])

  const currentStatusText = activeStatus

  const timestamp = (ispuMode === 'realtime' ? (sensorReadings?.created_at || effectiveData?.created_at) : (effectiveData?.created_at || sensorReadings?.created_at))
  const effectivePm25 = isReadingValid && !lastValidIsNewer
    ? Number(sensorReadings.pm25)
    : (currentLastValid?.pm25 ?? (hasSensors && Number(sensorReadings.pm25) > 0 ? Number(sensorReadings.pm25) : (effectiveData?.sensor_readings?.pm25 != null ? Number(effectiveData.sensor_readings.pm25) : null)))

  const effectiveCo = isReadingValid && !lastValidIsNewer
    ? Number(sensorReadings.co)
    : (currentLastValid?.co ?? (hasSensors && Number(sensorReadings.co) > 0 ? Number(sensorReadings.co) : (effectiveData?.sensor_readings?.co != null ? Number(effectiveData.sensor_readings.co) : null)))

  const effectiveTimestamp = isAbnormal
    ? (currentLastValid?.timestamp || device?.last_seen_at || timestamp || null)
    : (ispuMode === 'realtime'
        ? (((!isReadingValid || lastValidIsNewer) && currentLastValid?.timestamp) ? currentLastValid.timestamp : (timestamp || null))
        : (effectiveData?.created_at || timestamp || null))

  const formattedTime = formatWibTime(effectiveTimestamp)
  const pm25Formatted = effectivePm25 != null ? effectivePm25.toFixed(1) : '--'
  const coFormatted   = effectiveCo   != null ? effectiveCo.toFixed(1)   : '--'

  // Sinkronisasi nilai serempak untuk skor, status, dan polutan
  const currentScoreStr = activeStatus === 'Mengumpulkan data' ? '--' : activeFuzzyScore.toFixed(0)
  const [displayedScore, setDisplayedScore] = useState<string>(currentScoreStr)
  const [displayedStatus, setDisplayedStatus] = useState<string>(currentStatusText)
  const [displayedPm25, setDisplayedPm25] = useState(pm25Formatted)
  const [displayedCo, setDisplayedCo] = useState(coFormatted)
  const [isTransitioningIspu, setIsTransitioningIspu] = useState(false)
  const ispuTimerRef = useRef<NodeJS.Timeout | null>(null)
  const prevDeviceIdRef = useRef(device?.id)
  const prevModeRef = useRef(ispuMode)

  // Saat perangkat berganti (pilih perangkat di peta / dropdown):
  // sinkronkan semua nilai seketika selama isTransitioningData aktif pada parent
  if (prevDeviceIdRef.current !== device?.id) {
    prevDeviceIdRef.current = device?.id
    prevModeRef.current = ispuMode
    if (ispuTimerRef.current) clearTimeout(ispuTimerRef.current)
    setDisplayedScore(currentScoreStr)
    setDisplayedStatus(currentStatusText)
    setDisplayedPm25(pm25Formatted)
    setDisplayedCo(coFormatted)
    setIsTransitioningIspu(false)
  }

  // Transisi halus nilai skor, status & nilai polutan saat tab ISPU berpindah
  useEffect(() => {
    if (prevDeviceIdRef.current !== device?.id) return
    const isModeChanged = prevModeRef.current !== ispuMode
    prevModeRef.current = ispuMode

    if (isModeChanged) {
      setIsTransitioningIspu(true)
      if (ispuTimerRef.current) clearTimeout(ispuTimerRef.current)

      ispuTimerRef.current = setTimeout(() => {
        setDisplayedScore(currentScoreStr)
        setDisplayedStatus(currentStatusText)
        setDisplayedPm25(pm25Formatted)
        setDisplayedCo(coFormatted)
        requestAnimationFrame(() => {
          setIsTransitioningIspu(false)
        })
      }, 280)
      return
    }

    // Jika mode sama (misal ada live sensor update baru), update nilai seketika tanpa delay fade
    if (displayedScore !== currentScoreStr) setDisplayedScore(currentScoreStr)
    if (displayedStatus !== currentStatusText) setDisplayedStatus(currentStatusText)
    if (displayedPm25 !== pm25Formatted) setDisplayedPm25(pm25Formatted)
    if (displayedCo !== coFormatted) setDisplayedCo(coFormatted)
  }, [ispuMode, currentScoreStr, currentStatusText, displayedScore, displayedStatus, pm25Formatted, coFormatted, displayedPm25, displayedCo, device?.id])

  useEffect(() => {
    return () => {
      if (ispuTimerRef.current) clearTimeout(ispuTimerRef.current)
    }
  }, [])

  const statusColorHex = getStatusColorHex(displayedStatus)

  return (
    <div id="hero-section" className="w-full bg-[#F7F5F2] min-h-[100dvh] md:h-[100dvh] flex flex-col relative overflow-visible md:overflow-hidden">

      {/* Background Image & Overlays */}
      <div className="absolute inset-0 pointer-events-none select-none z-0">
        <div
          className="absolute right-0 bottom-0 w-full h-[90%] md:w-[85%] bg-no-repeat bg-cover bg-[right_bottom]"
          style={{
            backgroundImage: "url('/background.webp')",
            opacity: 0.55,
          }}
        />
        <div className="absolute inset-0 bg-[#F0EDE8]/30" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#F7F5F2] from-[8%] via-[#F7F5F2]/40 via-[40%] to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#F7F5F2] from-[12%] via-[#F7F5F2]/50 via-[50%] to-transparent" />
        <div className="absolute top-0 left-0 w-[55%] h-full bg-gradient-to-r from-[#F7F5F2]/80 via-[#F7F5F2]/20 to-transparent" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_transparent_50%,_#E8E5E0/20_100%)]" />
      </div>

      {/* Topbar */}
      <div className="relative z-10 px-6 lg:px-10 py-3 sm:py-4 md:py-5 flex items-center shrink-0 animate-fade-up w-full" style={{ animationDelay: '40ms' }}>
        <div className="w-full text-[12px] md:text-[13px] text-[#595959]">
          {geoLocationSlot}
        </div>
      </div>

      {/* Main hero area */}
      <div className="relative z-10 flex-1 max-w-[1280px] w-full mx-auto px-5 sm:px-6 lg:px-10 py-3 sm:py-5 md:py-4 lg:py-6 flex flex-col justify-start md:justify-center min-h-0 overflow-visible md:overflow-hidden">

        <div className="grid grid-cols-1 md:grid-cols-[1.1fr_1fr] lg:grid-cols-[1.2fr_1fr] gap-5 sm:gap-6 md:gap-10 lg:gap-16 items-start min-h-0">

          {/* Kolom Kiri: Lokasi + Skor ISPU */}
          <div className="flex flex-col gap-3 sm:gap-3.5 md:gap-4 lg:gap-5">

            {/* Nama lokasi */}
            <div className="animate-fade-up" style={{ animationDelay: '80ms' }}>
              <p className="font-mono text-[12px] tracking-[0.15em] text-[#8C8C8C] font-medium uppercase mb-1">
                Titik Pemantauan
              </p>
              <h1 className={`text-[22px] md:text-[30px] lg:text-[40px] font-bold text-[#2A2A2A] leading-[1.15] tracking-tight transition-all duration-200 ease-out ${
                isTransitioningData ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
              }`}>
                {effectiveLocation.name}
              </h1>
            </div>

            <div className="animate-fade-up" style={{ animationDelay: '160ms' }}>

              {/* Status perangkat & waktu di atas ISPU */}
              {(isAbnormal || formattedTime) && (
                <div className={`flex items-center gap-1.5 font-mono text-[10px] sm:text-[11px] lg:text-[12px] tracking-[0.1em] text-[#8C8C8C] font-normal uppercase mb-2 sm:mb-2.5 flex-wrap transition-all duration-200 ease-out ${
                  isTransitioningData ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
                }`}>
                  {isAbnormal ? (
                    <>
                      <span>{deviceOperationalStatus === 'Bermasalah' ? 'PERANGKAT BERMASALAH' : 'PERANGKAT NONAKTIF'}</span>
                      {formattedTime && <span className="text-[#8C8C8C] text-[10px] sm:text-[11px] select-none">·</span>}
                      {formattedTime && <span>TERAKHIR AKTIF {formattedTime}</span>}
                    </>
                  ) : (
                    formattedTime && <span>TERAKHIR DIPERBARUI {formattedTime}</span>
                  )}
                </div>
              )}

              {/* Tampilan mobile: Mode switcher di atas, angka dan polutan berdampingan */}
              <div className="flex flex-col gap-3 sm:gap-4 md:hidden">
                <div className="flex flex-col gap-2 sm:gap-3">
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="font-mono text-[12px] tracking-[0.15em] text-[#8C8C8C] font-medium uppercase">
                      SKOR
                    </span>
                  </div>
                  <IspuModeTabs mode={ispuMode} onChange={handleModeChange} isClient={isClient} />
                </div>

                <div className={`flex items-start justify-between gap-4 transition-all duration-300 ease-out ${
                  isTransitioningData ? 'opacity-0 translate-y-1.5' : 'opacity-100 translate-y-0'
                }`}>
                  <div className={`flex flex-col shrink-0 transition-all duration-300 ease-out ${
                    isTransitioningIspu ? 'opacity-0 translate-y-1.5' : 'opacity-100 translate-y-0'
                  }`}>
                    <div
                      className="font-mono font-bold leading-none tracking-tighter pointer-events-none select-none transition-colors duration-300"
                      style={{ fontSize: 'clamp(56px, 18vw, 90px)', color: statusColorHex, lineHeight: 0.9, marginLeft: '-0.03em' }}
                    >
                      {displayedScore}
                    </div>
                    <p
                      className="font-sans font-medium text-[16px] tracking-tight mt-2 transition-colors duration-300"
                      style={{ color: statusColorHex }}
                    >
                      {displayedStatus}
                    </p>
                  </div>

                  <div className="flex flex-col shrink-0 gap-2 sm:gap-3">
                    <p className="font-mono text-[12px] tracking-[0.15em] font-medium text-[#8C8C8C] uppercase whitespace-nowrap">
                      Parameter Polutan
                    </p>
                    <div className="flex items-start gap-6">
                      {[
                        { label: 'PM2.5', value: displayedPm25, unit: 'µg/m³' },
                        { label: 'CO',    value: displayedCo,   unit: 'µg/m³' },
                      ].map(p => (
                        <div key={p.label} className="flex flex-col">
                          <span className="font-mono text-[11px] lg:text-[12px] font-medium tracking-[0.1em] text-[#8C8C8C] uppercase pb-[5px]">
                            {p.label}
                          </span>
                          <span className={`font-mono text-[20px] font-semibold text-[#2A2A2A] leading-tight mt-0.5 transition-all duration-300 ease-out ${
                            isTransitioningIspu ? 'opacity-0 translate-y-1.5' : 'opacity-100 translate-y-0'
                          }`}>
                            {p.value}
                          </span>
                          <span className="font-mono text-[12px] text-[#8C8C8C] mt-0.5">
                            {p.unit}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Tampilan desktop: Header ISPU di luar container transisi agar tab tidak kedip/lag */}
              <div className="hidden md:flex flex-col gap-4 lg:gap-5">
                <div className="flex flex-col gap-2 sm:gap-3">
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <span className="font-mono text-[12px] tracking-[0.15em] text-[#8C8C8C] font-medium uppercase">
                      SKOR
                    </span>
                  </div>
                  <IspuModeTabs mode={ispuMode} onChange={handleModeChange} isClient={isClient} />
                </div>

                <div className={`flex flex-col gap-4 lg:gap-5 transition-all duration-300 ease-out ${
                  isTransitioningData ? 'opacity-0 translate-y-1.5' : 'opacity-100 translate-y-0'
                }`}>
                  {/* Angka & Status ISPU */}
                  <div className={`flex flex-col transition-all duration-300 ease-out ${
                    isTransitioningIspu ? 'opacity-0 translate-y-1.5' : 'opacity-100 translate-y-0'
                  }`}>
                    <div
                      className="font-mono font-bold leading-none tracking-tighter pointer-events-none select-none transition-colors duration-300"
                      style={{ fontSize: 'clamp(60px, 11vw, 150px)', color: statusColorHex, lineHeight: 0.9, marginLeft: '-0.04em' }}
                    >
                      {displayedScore}
                    </div>
                    <p
                      className="font-sans font-medium text-[20px] lg:text-[24px] tracking-tight mt-2 transition-colors duration-300"
                      style={{ color: statusColorHex }}
                    >
                      {displayedStatus}
                    </p>
                  </div>

                  {/* Parameter Polutan */}
                  <div className="flex flex-col gap-2 sm:gap-3 pt-1">
                    <p className="font-mono text-[12px] tracking-[0.15em] font-medium text-[#8C8C8C] uppercase">
                      Parameter Polutan
                    </p>
                    <div className="flex items-start gap-8 lg:gap-10">
                      {[
                        { label: 'PM2.5', value: displayedPm25, unit: 'µg/m³' },
                        { label: 'CO',    value: displayedCo,   unit: 'µg/m³' },
                      ].map(p => (
                        <div key={p.label} className="flex flex-col">
                          <span className="font-mono text-[11px] lg:text-[12px] font-medium tracking-[0.1em] text-[#8C8C8C] uppercase pb-[5px]">{p.label}</span>
                          <span className={`font-mono text-[22px] md:text-[24px] lg:text-[28px] font-semibold text-[#2A2A2A] leading-tight mt-0.5 transition-all duration-300 ease-out ${
                            isTransitioningIspu ? 'opacity-0 translate-y-1.5' : 'opacity-100 translate-y-0'
                          }`}>
                            {p.value}
                          </span>
                          <span className="font-mono text-[12px] text-[#8C8C8C] mt-0.5">{p.unit}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

            </div>

            {/* Tombol Notifikasi */}
            <div className="animate-fade-up w-fit mt-1" style={{ animationDelay: '300ms' }}>
              <PushNotifButton initialSubscribed={initialPushSubscribed} />
            </div>

          </div>

          {/* Kolom Kanan: Rekomendasi */}
          <div id="hero-rekomendasi-card" className="flex flex-col md:pt-0">

            <div className="flex flex-col gap-3 sm:gap-4 md:gap-5">
              <div className="flex flex-col gap-2 sm:gap-3 animate-fade-up" style={{ animationDelay: '300ms' }}>
                <p className="font-mono text-[12px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
                  Rekomendasi Mitigasi
                </p>

                {/* Profile selector — sliding indicator */}
                <div className="flex items-end gap-0 flex-wrap relative" ref={tabsRef}>
                  <div
                    className={`absolute bottom-0 h-[1px] bg-[#2A2A2A] transition-all duration-300 ease-out z-10 ${!isClient ? 'opacity-0' : 'opacity-100'}`}
                    style={{ left: `${indicatorStyle.left}px`, width: `${indicatorStyle.width}px` }}
                  />
                  {profiles.map((p) => (
                    <button
                      key={p.id}
                      data-active={profile === p.id}
                      onClick={() => handleProfileChange(p.id)}
                      className={`group relative font-mono text-[11px] lg:text-[12px] tracking-[0.1em] uppercase pb-[5px] pr-3 lg:pr-4 transition-colors duration-200 ${
                        profile === p.id
                          ? 'text-[#2A2A2A] font-semibold'
                          : 'text-[#8C8C8C] font-medium hover:text-[#6B6560]'
                      }`}
                    >
                      {p.label}
                      {/* Hover underline — same bottom-0 as active indicator */}
                      <span
                        className={`absolute left-0 bottom-0 w-[calc(100%-12px)] lg:w-[calc(100%-16px)] h-[1px] bg-[#8C8C8C] origin-left transition-all duration-300 ease-out ${
                          profile !== p.id
                            ? 'scale-x-0 group-hover:scale-x-100 opacity-100'
                            : 'scale-x-100 opacity-0'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* List rekomendasi per profile (AI generated) */}
              <div className="animate-fade-up" style={{ animationDelay: '380ms' }}>
                <SmoothHeight>
                  {isFetchingRecs ? (
                    <div key="loading" className="py-2 animate-fade-subtle">
                      <p className="text-[13px] md:text-[14px] text-[#8C8C8C] font-normal leading-relaxed">
                        Sistem sedang membuatkan rekomendasi mitigasi berdasarkan kondisi saat ini.
                      </p>
                    </div>
                  ) : (
                    <div
                      key={`${profile}-${activeStatus === 'Mengumpulkan data' ? 'collecting' : 'active'}`}
                      className={`flex flex-col gap-2 sm:gap-2.5 md:gap-3 transition-all duration-200 ease-out animate-fade-subtle ${
                        isTransitioningData ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
                      }`}
                    >
                      {activeStatus !== 'Mengumpulkan data' && recs.length > 0 ? (
                        recs.map((rec: string, idx: number) => (
                          <div
                            key={`${effectiveData?.device_id || device?.id || ''}-${profile}-${idx}`}
                            className="flex items-start gap-2.5 sm:gap-3 md:gap-4 group"
                          >
                            <span className="font-mono text-[12px] font-medium text-[#8C8C8C] mt-0.5 shrink-0 w-4 tabular-nums">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <p className="text-[13px] md:text-[14px] lg:text-[15px] font-normal text-[#595959] leading-snug sm:leading-relaxed group-hover:text-[#2A2A2A] transition-colors duration-200">
                              {rec}
                            </p>
                          </div>
                        ))
                      ) : (
                        <p className="text-[13px] md:text-[14px] text-[#8C8C8C] font-normal leading-relaxed">
                          {activeStatus === 'Mengumpulkan data'
                            ? 'Sistem sedang mengumpulkan sampel data 24 jam pertama untuk menghasilkan evaluasi mutu udara dan rekomendasi mitigasi.'
                            : 'Tidak ada rekomendasi tersedia.'}
                        </p>
                      )}
                    </div>
                  )}
                </SmoothHeight>
              </div>

              {/* Link ke halaman lengkap */}
              <div className="animate-fade-up w-fit pt-1 sm:pt-0" style={{ animationDelay: '460ms' }}>
                <Link
                  href="/rekomendasi-mitigasi"
                  onClick={(e) => {
                    if (onNavigateToRekomendasi) {
                      e.preventDefault()
                      onNavigateToRekomendasi()
                    }
                  }}
                  className="relative group inline-flex items-center font-mono text-[12px] md:text-[13px] font-semibold tracking-wider text-[#2A2A2A] hover:text-[#595959] transition-colors duration-300 pb-0.5 mt-0.5 sm:mt-1 cursor-pointer"
                >
                  <span>Lihat rekomendasi lengkap</span>
                  <span className="absolute left-0 bottom-0 w-full h-[1px] bg-[#595959] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out" />
                </Link>
              </div>
            </div>

          </div>
        </div>

      </div>
    </div>
  )
}
