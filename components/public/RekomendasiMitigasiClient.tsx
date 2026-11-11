"use client"

import { useState, useEffect, useRef, useMemo } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Location, Device, AirQualityResultWithReading, IspuMode, AirQualityStatus } from '@/types'
import { evaluateAirQuality } from '@/lib/fuzzy'
import { getStatusColorHex } from '@/lib/utils/colors'
import { getDeviceOperationalStatus } from '@/lib/utils/deviceStatus'
import { ACTIVITY_RECOMMENDATIONS, profiles, Profile, AdaptiveProtocolItem, getPermenLhkFallbackNarrative, getAdaptiveProtocols } from '@/lib/constants/recommendations'
import { useIsClient } from '@/lib/utils'
import AnimateInView from './AnimateInView'
import SmoothHeight from './SmoothHeight'
import BackToTopButton from './BackToTopButton'
import PushNotifButton from './PushNotifButton'
import { ChevronDown } from 'lucide-react'

interface Props {
  locations: Location[]
  devices: Device[]
  latestResults: AirQualityResultWithReading[]
  initialAiData?: Record<string, { narrative: string; recommendations: Record<string, string[]> | null; protocols?: Record<string, AdaptiveProtocolItem[]> | null; status?: string }>
  onNavigateToHome?: () => void
  onNavigateToAuth?: () => void
  transitionPhase?: 'idle' | 'shrinking' | 'expanded' | 'expanding'
  onShrinkComplete?: () => void
  initialProfile?: Profile
  initialPushSubscribed?: boolean
  activeDeviceId?: string | null
  onDeviceChange?: (deviceId: string) => void
  ispuMode?: IspuMode
  initialLastValidReadings?: Record<string, { deviceId: string; fuzzyScore: number; status: string; pm25: number; co: number; timestamp: string | null }>
}

function formatWibTime(isoString: string | null): string | null {
  if (!isoString) return null
  try {
    const d = new Date(isoString)
    if (isNaN(d.getTime())) return null
    return d.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Jakarta',
      hour12: false,
    }).replace('.', ':')
  } catch {
    return null
  }
}

export default function RekomendasiMitigasiClient({
  locations,
  devices,
  latestResults,
  initialAiData,
  onNavigateToHome,
  onNavigateToAuth,
  transitionPhase = 'idle',
  onShrinkComplete,
  initialProfile = 'general',
  initialPushSubscribed,
  activeDeviceId: propsActiveDeviceId,
  onDeviceChange: propsOnDeviceChange,
  ispuMode: propsIspuMode,
  initialLastValidReadings,
}: Props) {
  const isShrinking = transitionPhase === 'shrinking'
  const isExpanding = transitionPhase === 'expanding'
  const [isDirectLoad] = useState(() => transitionPhase === 'expanded')
  const isClient = useIsClient()
  const [profile, setProfile] = useState<Profile>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('airq-profile') as Profile
      if (saved && profiles.some(p => p.id === saved)) return saved
    }
    return initialProfile
  })
  const [isInitialEntranceDone, setIsInitialEntranceDone] = useState(false)
  const [liveDevices, setLiveDevices] = useState<Device[]>(devices)
  const [liveResults, setLiveResults] = useState<AirQualityResultWithReading[]>(latestResults)

  useEffect(() => {
    setLiveDevices(devices)
  }, [devices])

  useEffect(() => {
    setLiveResults(latestResults)
  }, [latestResults])

  const [internalActiveId, setInternalActiveId] = useState<string | null>(devices.length > 0 ? devices[0].id : null)
  const currentActiveId = propsActiveDeviceId !== undefined ? propsActiveDeviceId : internalActiveId

  const latestDataMap = useMemo(() => {
    const map = new Map<string, AirQualityResultWithReading>()
    liveResults.forEach(r => { if (!map.has(r.device_id)) map.set(r.device_id, r) })
    return map
  }, [liveResults])

  const effectiveActiveDeviceId = useMemo(() => {
    if (currentActiveId && liveDevices.some(d => d.id === currentActiveId)) {
      return currentActiveId
    }
    const devWithData = liveDevices.find(d => latestDataMap.has(d.id))
    if (devWithData) return devWithData.id
    if (liveResults.length > 0 && liveResults[0]?.device_id) {
      return liveResults[0].device_id
    }
    return currentActiveId || (liveDevices[0]?.id ?? null)
  }, [currentActiveId, latestDataMap, liveDevices, liveResults])

  useEffect(() => {
    if (effectiveActiveDeviceId && effectiveActiveDeviceId !== currentActiveId && !currentActiveId) {
      if (propsOnDeviceChange) {
        propsOnDeviceChange(effectiveActiveDeviceId)
      } else {
        setInternalActiveId(effectiveActiveDeviceId)
      }
    }
  }, [effectiveActiveDeviceId, currentActiveId, propsOnDeviceChange])

  const activeDeviceId = effectiveActiveDeviceId || currentActiveId
  const [indicatorStyle, setIndicatorStyle] = useState({ left: 0, width: 0 })
  const [isLocOpen, setIsLocOpen] = useState(false)
  const [isTransitioningData, setIsTransitioningData] = useState(false)
  const [aiDataCache, setAiDataCache] = useState<
    Record<
      string,
      {
        narrative: string
        recommendations: Record<string, string[]> | null
        protocols?: Record<string, AdaptiveProtocolItem[]> | null
        status?: string
      }
    >
  >(() => initialAiData || {})

  useEffect(() => {
    if (initialAiData) {
      setAiDataCache(prev => ({ ...initialAiData, ...prev }))
    }
  }, [initialAiData])
  const tabsRef = useRef<HTMLDivElement>(null)
  const bannerContentRef = useRef<HTMLDivElement>(null)
  const locDropdownRef = useRef<HTMLDivElement>(null)
  const transitionTimerRef = useRef<NodeJS.Timeout | null>(null)
  const [bannerHeight, setBannerHeight] = useState<number | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsInitialEntranceDone(true)
    }, isDirectLoad ? 500 : 1100)
    return () => clearTimeout(timer)
  }, [isDirectLoad])

  const handleDeviceChange = (newDeviceId: string) => {
    if (newDeviceId === activeDeviceId || isTransitioningData) {
      setIsLocOpen(false)
      return
    }

    setIsLocOpen(false)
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
  }

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current)
    }
  }, [])

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (locDropdownRef.current && !locDropdownRef.current.contains(event.target as Node)) {
        setIsLocOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [])

  useEffect(() => {
    if (bannerContentRef.current) {
      const h = bannerContentRef.current.offsetHeight
      if (h > 0) setBannerHeight(h)
    }
  }, [devices])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('airq-profile') as Profile
      if (saved && profiles.some(p => p.id === saved)) {
        document.cookie = `airq-profile=${saved}; path=/; max-age=31536000; SameSite=Lax`
      } else if (initialProfile) {
        document.cookie = `airq-profile=${initialProfile}; path=/; max-age=31536000; SameSite=Lax`
        localStorage.setItem('airq-profile', initialProfile)
      }
    }
  }, [initialProfile])

  // Indikator aktif tab profil
  useEffect(() => {
    const updateIndicator = () => {
      if (tabsRef.current && isClient) {
        const activeTab = tabsRef.current.querySelector('[data-active="true"]') as HTMLButtonElement
        if (activeTab) {
          setIndicatorStyle({
            left: activeTab.offsetLeft,
            width: activeTab.offsetWidth - 16
          })
        }
      }
    }
    const timeout = setTimeout(updateIndicator, 50)
    window.addEventListener('resize', updateIndicator)
    return () => { clearTimeout(timeout); window.removeEventListener('resize', updateIndicator) }
  }, [profile, isClient])

  const handleProfileChange = (val: Profile) => {
    setProfile(val)
    if (typeof window !== 'undefined') {
      localStorage.setItem('airq-profile', val)
      document.cookie = `airq-profile=${val}; path=/; max-age=31536000; SameSite=Lax`
    }
  }

  const [internalIspuMode] = useState<IspuMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('airq-ispu-mode') as IspuMode
      if (saved === 'realtime' || saved === 'regulatory') return saved
    }
    return propsIspuMode || 'realtime'
  })
  const ispuMode = propsIspuMode !== undefined ? propsIspuMode : internalIspuMode

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedMode = localStorage.getItem('airq-ispu-mode') as IspuMode
      if (savedMode === 'realtime' || savedMode === 'regulatory') {
        document.cookie = `airq-ispu-mode=${savedMode}; path=/; max-age=31536000; SameSite=Lax`
      } else if (propsIspuMode) {
        document.cookie = `airq-ispu-mode=${propsIspuMode}; path=/; max-age=31536000; SameSite=Lax`
        localStorage.setItem('airq-ispu-mode', propsIspuMode)
      }
    }
  }, [propsIspuMode])

  const activeDevice   = liveDevices.find(d => d.id === activeDeviceId) ?? (liveDevices[0] ?? null)
  const fallbackLocation: Location | null = activeDevice ? {
    id: activeDevice.location_id || activeDevice.id,
    name: activeDevice.name,
    latitude: null,
    longitude: null,
    created_at: activeDevice.created_at,
  } : (locations[0] ?? null)
  const activeLocation = (activeDevice?.location_id ? locations.find(l => l.id === activeDevice.location_id) : null) ?? fallbackLocation
  const activeData     = activeDeviceId ? latestDataMap.get(activeDeviceId) : null

  const [tick, setTick] = useState(0)
  useEffect(() => {
    const checkOffline = () => {
      fetch('/api/check-devices').catch(() => {})
    }
    checkOffline()
    const timer = setInterval(() => {
      setTick(t => t + 1)
      checkOffline()
    }, 5000)
    return () => clearInterval(timer)
  }, [])

  const sensorReadings = activeData?.sensor_readings
  const hasSensors = sensorReadings?.pm25 != null && sensorReadings?.co != null
  const sensorTimestamp = sensorReadings?.created_at || activeDevice?.last_seen_at || activeData?.created_at || null

  const deviceOperationalStatus = useMemo(() => {
    return getDeviceOperationalStatus(activeDevice, sensorReadings?.created_at || sensorTimestamp)
  }, [activeDevice, sensorReadings?.created_at, sensorTimestamp, tick])

  const isAbnormal = deviceOperationalStatus !== 'Aktif'

  const isReadingValid = !isAbnormal && hasSensors &&
    Number(sensorReadings.pm25) > 0 && Number(sensorReadings.pm25) <= 2000 &&
    Number(sensorReadings.co) > 0   && Number(sensorReadings.co) <= 200000

  const currentFuzzy = useMemo(() => {
    if (!isReadingValid) return null
    return evaluateAirQuality(Number(sensorReadings.pm25), Number(sensorReadings.co))
  }, [isReadingValid, sensorReadings?.pm25, sensorReadings?.co])

  // Cache pembacaan valid terakhir per perangkat (fallback saat nonaktif/bermasalah)
  const lastValidMapRef = useRef<Record<string, {
    fuzzyScore: number
    status: AirQualityStatus
    pm25: number
    co: number
    timestamp: string | null
  }>>({})

  if (activeDeviceId && initialLastValidReadings?.[activeDeviceId] && !lastValidMapRef.current[activeDeviceId]) {
    const seed = initialLastValidReadings[activeDeviceId]
    lastValidMapRef.current[activeDeviceId] = {
      fuzzyScore: seed.fuzzyScore,
      status: seed.status as AirQualityStatus,
      pm25: seed.pm25,
      co: seed.co,
      timestamp: seed.timestamp,
    }
  }

  if (isReadingValid && currentFuzzy && activeDeviceId) {
    const currentRefTime = lastValidMapRef.current[activeDeviceId]?.timestamp
      ? new Date(lastValidMapRef.current[activeDeviceId].timestamp!).getTime()
      : 0
    const incomingTime = sensorTimestamp ? new Date(sensorTimestamp).getTime() : 0

    if (incomingTime >= currentRefTime) {
      lastValidMapRef.current[activeDeviceId] = {
        fuzzyScore: currentFuzzy.score,
        status: currentFuzzy.status as AirQualityStatus,
        pm25: Number(sensorReadings.pm25),
        co: Number(sensorReadings.co),
        timestamp: sensorTimestamp || null,
      }
    }
  } else if (activeDeviceId && !lastValidMapRef.current[activeDeviceId] && activeData && activeData.fuzzy_score > 0 && activeData.status !== 'Mengumpulkan data') {
    lastValidMapRef.current[activeDeviceId] = {
      fuzzyScore: activeData.fuzzy_score,
      status: activeData.status,
      pm25: hasSensors && Number(sensorReadings.pm25) > 0 ? Number(sensorReadings.pm25) : 0,
      co: hasSensors && Number(sensorReadings.co) > 0 ? Number(sensorReadings.co) : 0,
      timestamp: sensorTimestamp || null,
    }
  }

  const currentLastValid = activeDeviceId ? lastValidMapRef.current[activeDeviceId] : null
  const lastValidIsNewer = !!(
    currentLastValid?.timestamp &&
    sensorTimestamp &&
    new Date(currentLastValid.timestamp).getTime() > new Date(sensorTimestamp).getTime()
  )

  const effectiveTimestamp = isAbnormal
    ? (currentLastValid?.timestamp || activeDevice?.last_seen_at || sensorTimestamp || null)
    : (ispuMode === 'realtime'
        ? (((!isReadingValid || lastValidIsNewer) && currentLastValid?.timestamp) ? currentLastValid.timestamp : (sensorTimestamp || null))
        : (activeData?.created_at || sensorTimestamp || null))
  const formattedTime = formatWibTime(effectiveTimestamp)

  // Pemisahan murni antara Mode Waktu Nyata dan Mode Regulasi
  const activeFuzzyScore = ispuMode === 'realtime'
    ? (isAbnormal || lastValidIsNewer
        ? (currentLastValid?.fuzzyScore ?? (activeData?.fuzzy_score ?? 0))
        : (currentFuzzy?.score ?? currentLastValid?.fuzzyScore ?? (activeData?.fuzzy_score ?? 0)))
    : (activeData?.fuzzy_score ?? 0)

  const normalStatus: AirQualityStatus = ispuMode === 'realtime'
    ? (isAbnormal || lastValidIsNewer
        ? (currentLastValid?.status ?? (activeData?.status || 'Mengumpulkan data'))
        : ((currentFuzzy?.status as AirQualityStatus) ?? currentLastValid?.status ?? (activeData?.status || 'Mengumpulkan data')))
    : (activeData?.status || 'Mengumpulkan data')

  const status: AirQualityStatus = normalStatus

  const defaultNarrative = getPermenLhkFallbackNarrative(normalStatus)

  const lastValidCacheKey = (currentLastValid && activeDeviceId)
    ? `rt_${activeDeviceId}_${currentLastValid.status}_${Math.floor(currentLastValid.fuzzyScore / 10) * 10}`
    : null

  const cacheKey = ispuMode === 'realtime'
    ? (((isAbnormal || lastValidIsNewer) && lastValidCacheKey)
        ? lastValidCacheKey
        : `rt_${activeDeviceId}_${normalStatus}_${Math.floor((activeFuzzyScore ?? 0) / 10) * 10}`)
    : `reg_${activeData?.id || activeDeviceId || 'dev'}_${activeData?.status || 'nodata'}`

  const fetchedKeysRef = useRef<Set<string>>(new Set())

  const regulatoryAiData = useMemo(() => {
    const regStatus = activeData?.status || 'Sedang'
    const findRec = (key?: string | null) => {
      if (!key) return null
      const entry = aiDataCache[key] || initialAiData?.[key]
      if (!entry?.recommendations) return null
      if (entry.status && entry.status !== regStatus) return null
      return entry
    }

    if (activeData?.id) {
      const e = findRec(`reg_${activeData.id}_${regStatus}`) || findRec(activeData.id)
      if (e) return e
    }
    if (activeDeviceId) {
      const e = findRec(`reg_${activeDeviceId}_${regStatus}`)
      if (e) return e
    }
    if (activeDevice?.id) {
      const e = findRec(`reg_${activeDevice.id}_${regStatus}`)
      if (e) return e
    }
    return null
  }, [aiDataCache, initialAiData, activeData?.id, activeData?.status, activeDeviceId, activeDevice?.id])

  const activeAiData = useMemo(() => {
    const targetStatus = ispuMode === 'realtime' ? normalStatus : (activeData?.status || 'Sedang')
    const findRec = (key?: string | null) => {
      if (!key) return null
      const entry = aiDataCache[key] || initialAiData?.[key]
      if (!entry?.recommendations) return null
      if (entry.status && entry.status !== targetStatus) return null
      return entry
    }

    if (!activeDeviceId && !activeDevice?.id) return null

    if (ispuMode === 'realtime') {
      return (
        ((isAbnormal || lastValidIsNewer) && lastValidCacheKey ? findRec(lastValidCacheKey) : null)
        || findRec(cacheKey)
        || (activeDeviceId ? findRec(`rt_${activeDeviceId}_${normalStatus}`) : null)
        || (activeDevice?.id ? findRec(`rt_${activeDevice.id}_${normalStatus}`) : null)
        || null
      )
    } else {
      return (
        regulatoryAiData
        || findRec(cacheKey)
        || null
      )
    }
  }, [
    ispuMode,
    isAbnormal,
    lastValidIsNewer,
    lastValidCacheKey,
    cacheKey,
    activeDeviceId,
    activeDevice?.id,
    normalStatus,
    activeData?.status,
    regulatoryAiData,
    aiDataCache,
    initialAiData,
  ])

  const hasCachedRecs = !!activeAiData?.recommendations

  const canFetchAi = (
    ispuMode === 'realtime'
      ? (!!activeDeviceId && normalStatus !== 'Mengumpulkan data')
      : ((!!activeData?.id || !!activeDeviceId) && normalStatus !== 'Mengumpulkan data')
  )

  const [fetchingKeys, setFetchingKeys] = useState<Record<string, boolean>>({})

  const isFetchingRecs = canFetchAi && !hasCachedRecs && (
    fetchingKeys[cacheKey] ?? true
  )

  useEffect(() => {
    if (!canFetchAi || hasCachedRecs) return
    if (fetchedKeysRef.current.has(cacheKey)) return

    fetchedKeysRef.current.add(cacheKey)
    setFetchingKeys(prev => ({ ...prev, [cacheKey]: true }))

    const params = new URLSearchParams()
    if (ispuMode === 'realtime') {
      params.set('deviceId', activeDeviceId!)
      params.set('status', status)
      params.set('score', String(Math.round(activeFuzzyScore ?? 0)))
      const pm25Val = (isReadingValid && !lastValidIsNewer) ? sensorReadings?.pm25 : (currentLastValid?.pm25 ?? sensorReadings?.pm25)
      const coVal = (isReadingValid && !lastValidIsNewer) ? sensorReadings?.co : (currentLastValid?.co ?? sensorReadings?.co)
      if (pm25Val != null) params.set('pm25', String(pm25Val))
      if (coVal != null) params.set('co', String(coVal))
    } else {
      if (activeData?.id && !activeData.id.startsWith('device-')) params.set('resultId', activeData.id)
      if (activeDeviceId) params.set('deviceId', activeDeviceId)
    }

    fetch(`/api/ai-recommendation?${params.toString()}`)
      .then(async res => {
        if (!res.ok) return null
        const contentType = res.headers.get('content-type')
        if (!contentType || !contentType.includes('application/json')) return null
        return res.json().catch(() => null)
      })
      .then(json => {
        if (json?.success && json?.data?.narrative) {
          const entry = {
            narrative: json.data.narrative,
            recommendations: json.data.recommendations || null,
            protocols: json.data.protocols || null,
            status: ispuMode === 'realtime' ? normalStatus : (activeData?.status || 'Sedang'),
          }
          const statusKey = ispuMode === 'realtime'
            ? `rt_${activeDeviceId}_${normalStatus}`
            : `reg_${activeData?.id || activeDeviceId || 'dev'}_${activeData?.status || 'Sedang'}`
          const devRegKey = ispuMode === 'regulatory' && activeDeviceId
            ? `reg_${activeDeviceId}_${activeData?.status || 'Sedang'}`
            : null

          setAiDataCache(prev => ({
            ...prev,
            [cacheKey]: entry,
            [statusKey]: entry,
            ...(devRegKey ? { [devRegKey]: entry } : {}),
          }))
        } else {
          fetchedKeysRef.current.delete(cacheKey)
        }
      })
      .catch(() => {
        fetchedKeysRef.current.delete(cacheKey)
      })
      .finally(() => {
        setFetchingKeys(prev => {
          const next = { ...prev }
          delete next[cacheKey]
          return next
        })
      })
  }, [cacheKey, canFetchAi, hasCachedRecs, activeData?.id, activeData?.status, activeDeviceId, status, ispuMode, activeFuzzyScore, sensorReadings?.pm25, sensorReadings?.co, normalStatus])

  const displayNarrative = (activeAiData?.narrative && activeAiData.narrative.trim().length > 0) ? activeAiData.narrative : defaultNarrative
  const currentRecs = (activeAiData?.recommendations && activeAiData.recommendations[profile] && activeAiData.recommendations[profile].length > 0)
    ? activeAiData.recommendations[profile]
    : (ACTIVITY_RECOMMENDATIONS[status]?.[profile] ?? [])

  const currentScoreStr = status === 'Mengumpulkan data' ? '--' : activeFuzzyScore?.toFixed(0) || '--'
  // State transisi serempak untuk skor, status, dan polutan
  const effectivePm25 = isReadingValid && !lastValidIsNewer
    ? Number(sensorReadings.pm25)
    : (currentLastValid?.pm25 ?? (hasSensors && Number(sensorReadings.pm25) > 0 ? Number(sensorReadings.pm25) : (activeData?.sensor_readings?.pm25 != null ? Number(activeData.sensor_readings.pm25) : null)))

  const effectiveCo = isReadingValid && !lastValidIsNewer
    ? Number(sensorReadings.co)
    : (currentLastValid?.co ?? (hasSensors && Number(sensorReadings.co) > 0 ? Number(sensorReadings.co) : (activeData?.sensor_readings?.co != null ? Number(activeData.sensor_readings.co) : null)))

  const pm25Formatted = effectivePm25 != null ? effectivePm25.toFixed(1) : '--'
  const coFormatted   = effectiveCo   != null ? effectiveCo.toFixed(1)   : '--'

  const [displayedScore, setDisplayedScore] = useState<string>(currentScoreStr)
  const [displayedStatus, setDisplayedStatus] = useState<string>(status)
  const [displayedPm25, setDisplayedPm25] = useState(pm25Formatted)
  const [displayedCo, setDisplayedCo] = useState(coFormatted)
  const [isTransitioningMetrics, setIsTransitioningMetrics] = useState(false)
  const metricsTimerRef = useRef<NodeJS.Timeout | null>(null)
  const prevDeviceIdRef = useRef(activeDeviceId)
  const prevModeRef = useRef(ispuMode)

  // Sinkronkan state seketika saat prop device berubah (adjust state during render)
  if (prevDeviceIdRef.current !== activeDeviceId) {
    prevDeviceIdRef.current = activeDeviceId
    prevModeRef.current = ispuMode
    setDisplayedScore(currentScoreStr)
    setDisplayedStatus(status)
    setDisplayedPm25(pm25Formatted)
    setDisplayedCo(coFormatted)
  }

  useEffect(() => {
    if (prevDeviceIdRef.current !== activeDeviceId) return
    const isModeChanged = prevModeRef.current !== ispuMode
    prevModeRef.current = ispuMode

    const isScoreChanged = displayedScore !== currentScoreStr || displayedStatus !== status
    const isPollutantChanged = displayedPm25 !== pm25Formatted || displayedCo !== coFormatted

    if (!isModeChanged && !isScoreChanged && !isPollutantChanged) return

    setIsTransitioningMetrics(true)
    if (metricsTimerRef.current) clearTimeout(metricsTimerRef.current)

    metricsTimerRef.current = setTimeout(() => {
      setDisplayedScore(currentScoreStr)
      setDisplayedStatus(status)
      setDisplayedPm25(pm25Formatted)
      setDisplayedCo(coFormatted)
      requestAnimationFrame(() => {
        setIsTransitioningMetrics(false)
      })
    }, 180)
  }, [ispuMode, currentScoreStr, status, displayedScore, displayedStatus, pm25Formatted, coFormatted, displayedPm25, displayedCo, activeDeviceId])

  const statusColorHex = getStatusColorHex(displayedStatus)

  useEffect(() => {
    return () => {
      if (metricsTimerRef.current) clearTimeout(metricsTimerRef.current)
    }
  }, [])

  // Pre-fetch data AI untuk semua titik pantau agar transisi lokasi langsung mulus
  useEffect(() => {
    liveDevices.forEach(d => {
      const data = latestDataMap.get(d.id)
      const regStatus = data?.status || 'Sedang'
      const regKey = `reg_${d.id}_${regStatus}`
      const resKey = data?.id ? `reg_${data.id}_${regStatus}` : null
      const hasExistingRecs = !!(
        aiDataCache[regKey]?.recommendations ||
        initialAiData?.[regKey]?.recommendations ||
        (resKey && (aiDataCache[resKey]?.recommendations || initialAiData?.[resKey]?.recommendations)) ||
        (data?.id && (aiDataCache[data.id]?.recommendations || initialAiData?.[data.id]?.recommendations))
      )
      if (data?.id && !hasExistingRecs && data.status !== 'Mengumpulkan data') {
        const p = new URLSearchParams()
        if (!data.id.startsWith('device-')) p.set('resultId', data.id)
        p.set('deviceId', d.id)
        fetch(`/api/ai-recommendation?${p.toString()}`)
          .then(async res => {
            if (!res.ok) return null
            const contentType = res.headers.get('content-type')
            if (!contentType || !contentType.includes('application/json')) return null
            return res.json().catch(() => null)
          })
          .then(json => {
            if (json?.success && json?.data?.narrative) {
              const entry = {
                narrative: json.data.narrative,
                recommendations: json.data.recommendations || null,
                protocols: json.data.protocols || null,
                status: regStatus,
              }
              setAiDataCache(prev => ({
                ...prev,
                [regKey]: entry,
                ...(resKey ? { [resKey]: entry } : {}),
                ...(data.id ? { [data.id]: entry } : {}),
              }))
            }
          })
          .catch(() => {})
      }
    })
  }, [liveDevices, latestDataMap, aiDataCache, initialAiData])

  const currentProfileLabel = useMemo(() => {
    return profiles.find(p => p.id === profile)?.label || 'Umum'
  }, [profile])

  const adaptiveProtocols = useMemo(() => {
    const aiProtocols = activeAiData?.protocols?.[profile]
    if (aiProtocols && aiProtocols.length > 0) {
      return aiProtocols
    }
    return getAdaptiveProtocols(status, profile)
  }, [activeAiData?.protocols, status, profile])
  // Tampilan ketika perangkat belum didaftarkan sama sekali
  if (liveDevices.length === 0) {
    return (
      <div className="w-full min-h-screen bg-[#F7F5F2] font-sans text-[#2A2A2A] flex flex-col">
        {/* Top Area (Header) */}
        <div
          className={`w-full bg-[#E7E5E1] border-b border-[#DCD9D4] relative ${
            isShrinking
              ? 'animate-hero-shrink'
              : isExpanding
              ? 'animate-hero-expand'
              : ''
          }`}
          style={{
            ...(bannerHeight ? { '--hero-target-height': `${bannerHeight}px` } as React.CSSProperties : {})
          }}
          onAnimationEnd={(e) => {
            if (e.animationName === 'hero-shrink-banner' && onShrinkComplete) {
              onShrinkComplete()
            }
          }}
        >
          {/* Background Image & Overlays Crossfade from Beranda */}
          {(isShrinking || isExpanding) && (
            <div
              className={`absolute inset-0 pointer-events-none select-none z-0 overflow-hidden ${
                isShrinking ? 'animate-photo-dissolve' : 'animate-photo-appear'
              }`}
            >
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
            </div>
          )}

          <div
            ref={bannerContentRef}
            className="max-w-[1280px] w-full mx-auto px-6 lg:px-10 relative z-10"
            style={
              isExpanding
                ? { opacity: 0, transform: 'translateY(12px)', transition: 'all 200ms ease' }
                : {}
            }
          >
            <div
              className={`py-8 md:py-10 lg:py-12 border-b border-[#DCD9D4] ${
                !isExpanding ? 'animate-fade-up' : ''
              }`}
              style={{ animationDelay: isDirectLoad ? '0ms' : '320ms' }}
            >
              <div className="flex items-center justify-between gap-4">
                <h1 className="text-[26px] md:text-[34px] lg:text-[42px] font-bold text-[#2A2A2A] leading-tight tracking-tight">
                  Rekomendasi Mitigasi
                </h1>
                <Link
                  href="/"
                  onClick={(e) => {
                    if (onNavigateToHome) {
                      e.preventDefault()
                      onNavigateToHome()
                    }
                  }}
                  className="relative group inline-flex items-center font-mono text-[12px] md:text-[13px] font-semibold tracking-wider text-[#2A2A2A] hover:text-[#595959] transition-colors duration-300 pb-0.5 shrink-0 cursor-pointer"
                >
                  <span>← Kembali</span>
                  <span className="absolute left-0 bottom-0 w-full h-[1px] bg-[#595959] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out" />
                </Link>
              </div>
              <p
                className={`text-[15px] md:text-[17px] font-normal text-[#595959] leading-normal mt-2 ${
                  !isExpanding ? 'animate-fade-up' : ''
                }`}
                style={{ animationDelay: isDirectLoad ? '40ms' : '400ms' }}
              >
                Sesuaikan aktivitas dengan kondisi udara saat ini.
              </p>
            </div>
          </div>
        </div>

        {/* Empty Content */}
        <div
          className={`flex-1 max-w-[1280px] w-full mx-auto px-6 lg:px-10 flex flex-col justify-center items-start pb-24 md:pb-32 mt-12 md:mt-0`}
          style={{
            ...(isExpanding ? { opacity: 0, transform: 'translateY(16px)', transition: 'all 200ms ease' } : {})
          }}
        >
          <h2 className="text-[24px] md:text-[32px] lg:text-[40px] font-bold text-[#2A2A2A] leading-[1.15] tracking-tight max-w-2xl animate-fade-up" style={{ animationDelay: isDirectLoad ? '80ms' : '680ms' }}>
            Tidak ada rekomendasi saat ini.
          </h2>
          <p className="text-[15px] md:text-[17px] text-[#595959] leading-relaxed mt-4 md:mt-5 max-w-xl animate-fade-up" style={{ animationDelay: isDirectLoad ? '160ms' : '880ms' }}>
            Sistem belum menerima data kualitas udara dari sensor apa pun. Rekomendasi mitigasi akan otomatis muncul di sini segera setelah sistem mulai melakukan pemantauan.
          </p>
        </div>
      </div>
    )
  }
  return (
    <div className="w-full min-h-screen bg-[#F7F5F2] font-sans text-[#2A2A2A] flex flex-col">

      {/* Area atas: Judul dan ringkasan ISPU */}
      <div
        id="rekomendasi-hero"
        className={`w-full bg-[#E7E5E1] border-b border-[#DCD9D4] relative ${
          isShrinking
            ? 'animate-hero-shrink'
            : isExpanding
            ? 'animate-hero-expand'
            : ''
        }`}
        style={{
          ...(bannerHeight ? { '--hero-target-height': `${bannerHeight}px` } as React.CSSProperties : {})
        }}
        onAnimationEnd={(e) => {
          if (e.animationName === 'hero-shrink-banner' && onShrinkComplete) {
            onShrinkComplete()
          }
        }}
      >
        {/* Background Image & Overlays Crossfade from Beranda */}
        {(isShrinking || isExpanding) && (
          <div
            className={`absolute inset-0 pointer-events-none select-none z-0 overflow-hidden ${
              isShrinking ? 'animate-photo-dissolve' : 'animate-photo-appear'
            }`}
          >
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
          </div>
        )}

        <div ref={bannerContentRef} className="max-w-[1280px] w-full mx-auto px-6 lg:px-10 relative z-10">
          
          {/* Header halaman */}
          <div
            className={`py-8 md:py-10 lg:py-12 border-b border-[#DCD9D4] ${
              !isExpanding ? 'animate-fade-up' : ''
            }`}
            style={{
              animationDelay: isDirectLoad ? '0ms' : '320ms',
              ...(isExpanding ? { opacity: 0, transform: 'translateY(12px)', transition: 'all 200ms ease' } : {})
            }}
          >
            <div className="flex items-center justify-between gap-4">
              <h1 className="text-[26px] md:text-[34px] lg:text-[42px] font-bold text-[#2A2A2A] leading-tight tracking-tight">
                Rekomendasi Mitigasi
              </h1>
              <Link
                href="/"
                onClick={(e) => {
                  if (onNavigateToHome) {
                    e.preventDefault()
                    onNavigateToHome()
                  }
                }}
                className="relative group inline-flex items-center font-mono text-[12px] md:text-[13px] font-semibold tracking-wider text-[#2A2A2A] hover:text-[#595959] transition-colors duration-300 pb-0.5 shrink-0 cursor-pointer"
              >
                <span>← Kembali</span>
                <span className="absolute left-0 bottom-0 w-full h-[1px] bg-[#595959] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out" />
              </Link>
            </div>
            <p
              className={`text-[15px] md:text-[17px] font-normal text-[#595959] leading-normal mt-2 ${
                !isExpanding ? 'animate-fade-up' : ''
              }`}
              style={{ animationDelay: isDirectLoad ? '40ms' : '400ms' }}
            >
              Sesuaikan aktivitas dengan kondisi udara saat ini.
            </p>
          </div>

          {/* Informasi kondisi udara */}
          {(activeData || activeDevice) && activeLocation && (
            <div
              className={`py-6 md:py-8 ${!isExpanding ? 'animate-fade-up' : ''}`}
              style={{
                animationDelay: isDirectLoad ? '80ms' : '480ms',
                ...(isExpanding ? { opacity: 0, transform: 'translateY(12px)', transition: 'all 200ms ease' } : {})
              }}
            >
              <div className="flex flex-wrap items-start gap-y-5 gap-x-8 md:gap-x-12">

                {/* Titik Pemantauan — digabung dengan dropdown */}
                <div className="flex flex-col relative" ref={locDropdownRef}>
                  <p className="font-mono text-[12px] tracking-[0.15em] text-[#8C8C8C] font-medium uppercase mb-1">
                    Titik Pemantauan
                  </p>
                  {liveDevices.length > 1 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setIsLocOpen(!isLocOpen)}
                        className="group flex items-center gap-2 text-left focus:outline-none cursor-pointer select-none"
                        title="Ganti titik pemantauan"
                      >
                        <span className={`font-sans font-bold text-[17px] md:text-[20px] text-[#2A2A2A] leading-tight group-hover:text-[#595959] transition-all duration-200 ${
                          isTransitioningData ? 'opacity-0 translate-y-0.5' : 'opacity-100 translate-y-0'
                        }`}>
                          {activeLocation?.name || activeDevice?.name || 'Pilih Lokasi'}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 text-[#8C8C8C] group-hover:text-[#2A2A2A] transition-transform duration-200 shrink-0 ${
                            isLocOpen ? 'rotate-180 text-[#2A2A2A]' : ''
                          }`}
                        />
                      </button>

                      {isLocOpen && (
                        <div
                          className={`absolute left-0 top-full mt-2 min-w-[220px] w-max max-w-[340px] bg-[#F7F5F2] border border-[#DCD9D4] shadow-[0_6px_20px_rgba(0,0,0,0.08)] z-50 py-1 origin-top-left animate-fade-in ${
                            liveDevices.length > 5 ? 'max-h-[210px] overflow-y-auto' : ''
                          }`}
                        >
                          {liveDevices.map(d => {
                            const loc = locations.find(l => l.id === d.location_id)
                            const isSelected = d.id === activeDeviceId
                            const locName = loc?.name || d.name || d.id
                            return (
                              <button
                                key={d.id}
                                type="button"
                                onClick={() => handleDeviceChange(d.id)}
                                className={`w-full text-left px-4 py-2.5 text-[14px] transition-colors ${
                                  isSelected
                                    ? 'text-[#2A2A2A] font-bold bg-[#EAE8E4]'
                                    : 'text-[#595959] font-medium hover:text-[#2A2A2A] hover:bg-[#F0EDE8]'
                                }`}
                              >
                                <span className="truncate block">{locName}</span>
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="font-sans font-bold text-[17px] md:text-[20px] text-[#2A2A2A] leading-tight">
                      {activeLocation?.name || activeDevice?.name || '-'}
                    </p>
                  )}
                </div>

                <div className="w-px self-stretch bg-[#DCD9D4] hidden sm:block" />

                {/* Skor Kualitas Udara */}
                <div className="flex flex-col">
                  <div className="flex items-center gap-1.5 whitespace-nowrap mb-1 flex-wrap">
                    <span className="font-mono text-[12px] tracking-[0.15em] text-[#8C8C8C] font-medium uppercase">
                      SKOR
                    </span>
                    {isAbnormal ? (
                      <>
                        <span className="text-[#8C8C8C] text-[10px] select-none">·</span>
                        <span className="font-mono text-[10px] md:text-[11px] text-[#8C8C8C] font-normal uppercase tracking-wider">
                          {deviceOperationalStatus === 'Bermasalah' ? 'PERANGKAT BERMASALAH' : 'PERANGKAT NONAKTIF'}
                        </span>
                        {formattedTime && (
                          <>
                            <span className="text-[#8C8C8C] text-[10px] select-none">·</span>
                            <span className="font-mono text-[10px] md:text-[11px] text-[#8C8C8C] font-normal uppercase tracking-wider">
                              TERAKHIR AKTIF {formattedTime}
                            </span>
                          </>
                        )}
                      </>
                    ) : (
                      formattedTime && (
                        <>
                          <span className="text-[#8C8C8C] text-[10px] select-none">·</span>
                          <span className="font-mono text-[10px] md:text-[11px] text-[#8C8C8C] font-normal uppercase tracking-wider">
                            TERAKHIR DIPERBARUI {formattedTime}
                          </span>
                        </>
                      )
                    )}
                  </div>
                  <div className={`flex flex-col items-start transition-all duration-200 ease-out ${
                    isTransitioningData || isTransitioningMetrics ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
                  }`}>
                    <span
                      className="font-mono font-bold leading-none tracking-tighter transition-colors duration-500"
                      style={{ fontSize: 'clamp(32px, 6vw, 48px)', color: statusColorHex }}
                    >
                      {displayedScore}
                    </span>
                    <span
                      className="font-sans font-medium text-[14px] md:text-[15px] tracking-tight mt-1 transition-colors duration-500"
                      style={{ color: statusColorHex }}
                    >
                      {displayedStatus}
                    </span>
                  </div>
                </div>

                <div className="w-px self-stretch bg-[#DCD9D4] hidden sm:block" />

                {/* Parameter Polutan */}
                <div className="flex flex-col gap-1">
                  <p className="font-mono text-[12px] tracking-[0.15em] text-[#8C8C8C] font-medium uppercase mb-1">
                    Parameter Polutan
                  </p>
                  <div className="flex items-start gap-8 lg:gap-10">
                    {[
                      { label: 'PM2.5', value: displayedPm25, unit: 'µg/m³' },
                      { label: 'CO',    value: displayedCo,   unit: 'µg/m³' },
                    ].map(p => (
                      <div key={p.label} className="flex flex-col">
                        <span className="font-mono text-[12px] font-medium tracking-[0.1em] text-[#8C8C8C] uppercase">{p.label}</span>
                        <span className={`font-mono text-[22px] md:text-[24px] font-semibold text-[#2A2A2A] leading-tight mt-0.5 transition-all duration-200 ease-out ${
                          isTransitioningData || isTransitioningMetrics ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
                        }`}>{p.value}</span>
                        <span className="font-mono text-[12px] text-[#8C8C8C] mt-0.5">{p.unit}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="w-px self-stretch bg-[#DCD9D4] hidden md:block" />

                {/* Tombol Notifikasi */}
                <div className="flex flex-col justify-end self-center pb-0.5">
                  <PushNotifButton initialSubscribed={initialPushSubscribed} />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Konten utama */}
      <div
        className="flex-1 max-w-[1280px] w-full mx-auto px-6 lg:px-10"
        style={isExpanding ? { opacity: 0, transform: 'translateY(16px)', transition: 'all 200ms ease' } : {}}
      >

        {/* Ringkasan rekomendasi mitigasi */}
        <div className="py-8 md:py-10 border-b border-[#E5E2DC]">
          <div className="flex flex-col gap-3 animate-fade-up" style={{ animationDelay: isDirectLoad ? '80ms' : '520ms' }}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="font-mono text-[12px] md:text-[13px] font-medium tracking-[0.2em] text-[#8C8C8C] uppercase">
                Ringkasan Rekomendasi
              </p>
              {status !== 'Mengumpulkan data' && activeData?.dominant_pollutant && (
                <span className={`font-mono text-[11px] text-[#8C8C8C] tracking-wider uppercase transition-all duration-200 ease-out ${
                  isTransitioningData ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
                }`}>
                  Polutan dominan: <span className="font-medium text-[#2A2A2A]">{activeData.dominant_pollutant}</span>
                </span>
              )}
            </div>
            <SmoothHeight>
              {isFetchingRecs ? (
                <div key="loading" className="py-2 animate-fade-subtle">
                  <p className="text-[15px] md:text-[17px] text-[#8C8C8C] font-normal leading-relaxed max-w-4xl">
                    Sistem sedang membuatkan rekomendasi mitigasi berdasarkan kondisi saat ini.
                  </p>
                </div>
              ) : (
                <div
                  key={`${ispuMode}-${status === 'Mengumpulkan data' ? 'collecting' : status}`}
                  className={`transition-all duration-200 ease-out animate-fade-subtle ${
                    isTransitioningData ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
                  }`}
                >
                  <p className="text-[15px] md:text-[17px] text-[#2A2A2A] font-normal leading-relaxed max-w-4xl">
                    {displayNarrative}
                  </p>
                </div>
              )}
            </SmoothHeight>
          </div>
        </div>


        {/* Rekomendasi per profil */}
        <div className="py-8 md:py-10 lg:py-12 border-b border-[#E5E2DC]">

          <div 
            className={`flex flex-col gap-5 mb-6 ${!isExpanding ? 'animate-fade-up' : ''}`}
            style={{ animationDelay: isDirectLoad ? '120ms' : '600ms' }}
          >
            <div>
              <p className="font-mono text-[12px] md:text-[13px] font-medium tracking-[0.2em] text-[#8C8C8C] uppercase mb-2">
                Rekomendasi per Profil
              </p>
              <p className="text-[15px] md:text-[17px] font-normal text-[#595959] leading-normal">
                Panduan aktivitas berdasarkan kondisi fisik.
              </p>
            </div>

            {/* Tab selector profil */}
            <div className="flex items-end gap-0 flex-wrap relative" ref={tabsRef}>
              <div
                className={`absolute bottom-0 h-[1px] bg-[#2A2A2A] transition-all duration-300 ease-out z-10 ${!isClient ? 'opacity-0' : 'opacity-100'}`}
                style={{ left: `${indicatorStyle.left}px`, width: `${indicatorStyle.width}px` }}
              />
              {profiles.map(p => (
                <button
                  key={p.id}
                  data-active={profile === p.id}
                  onClick={() => handleProfileChange(p.id as Profile)}
                  className={`group relative font-mono text-[11px] lg:text-[12px] tracking-[0.1em] uppercase pb-[5px] pr-4 lg:pr-5 transition-colors duration-200 ${
                    profile === p.id
                      ? 'text-[#2A2A2A] font-semibold'
                      : 'text-[#8C8C8C] font-medium hover:text-[#6B6560]'
                  }`}
                >
                  {p.label}
                  <span
                    className={`absolute left-0 bottom-0 w-[calc(100%-16px)] lg:w-[calc(100%-20px)] h-[1px] bg-[#8C8C8C] origin-left transition-all duration-300 ease-out ${
                      profile !== p.id
                        ? 'scale-x-0 group-hover:scale-x-100 opacity-100'
                        : 'scale-x-100 opacity-0'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Daftar rekomendasi */}
          <SmoothHeight>
            {isFetchingRecs ? (
              <div key="loading" className="py-4 animate-fade-subtle">
                <p className="text-[15px] md:text-[16px] text-[#8C8C8C] font-normal leading-relaxed">
                  Sistem sedang membuatkan rekomendasi mitigasi berdasarkan kondisi saat ini.
                </p>
              </div>
            ) : (
              <div
                key={`${ispuMode}-${status === 'Mengumpulkan data' ? 'collecting' : profile}`}
                className={`flex flex-col transition-all duration-200 ease-out animate-fade-subtle ${
                  isTransitioningData ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
                }`}
              >
                {status !== 'Mengumpulkan data' && currentRecs.length > 0 ? (
                  currentRecs.map((rec: string, idx: number) => (
                    <div
                      key={`${activeDeviceId}-${profile}-${idx}`}
                      className="flex items-start gap-5 md:gap-8 py-4 border-t border-[#E5E2DC] first:border-t-0 group"
                    >
                      <span className="font-mono text-[12px] font-medium text-[#8C8C8C] mt-0.5 shrink-0 w-5 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <p className="text-[15px] md:text-[16px] font-normal text-[#595959] leading-normal group-hover:text-[#2A2A2A] transition-colors duration-200">
                        {rec}
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="font-mono text-[13px] text-[#8C8C8C] py-4">
                    {status === 'Mengumpulkan data'
                      ? 'Sistem sedang menghimpun data konsentrasi polutan selama 24 jam pertama sesuai kaidah pengukuran kualitas udara resmi Permen LHK No. 14 Tahun 2020.'
                      : 'Data rekomendasi tidak tersedia untuk kondisi ini.'}
                  </p>
                )}
              </div>
            )}
          </SmoothHeight>

        </div>

        {/* Protokol Perlindungan */}
        <AnimateInView className="py-8 md:py-10 lg:py-12" delay="120ms">

          <div className="mb-6">
            <p className="font-mono text-[12px] md:text-[13px] font-medium tracking-[0.2em] text-[#8C8C8C] uppercase mb-2">
              Protokol Perlindungan
            </p>
            <p className="text-[15px] md:text-[17px] font-normal text-[#595959] leading-normal">
              {status === 'Mengumpulkan data'
                ? 'Langkah preventif umum selama periode inisialisasi sensor.'
                : `Panduan proteksi dan respon fisik profil ${currentProfileLabel} pada kondisi ${status}${isAbnormal ? ' (Observasi Terakhir)' : ''}.`}
            </p>
          </div>

          <SmoothHeight>
            {isFetchingRecs ? (
              <div key="loading" className="py-4 animate-fade-subtle">
                <p className="text-[15px] md:text-[16px] text-[#8C8C8C] font-normal leading-relaxed">
                  Sistem sedang membuatkan protokol perlindungan berdasarkan kondisi saat ini.
                </p>
              </div>
            ) : (
              <div
                key={`${ispuMode}-${status === 'Mengumpulkan data' ? 'collecting' : profile}`}
                className={`grid grid-cols-1 md:grid-cols-2 md:gap-x-12 lg:gap-x-16 transition-all duration-200 ease-out animate-fade-subtle ${
                  isTransitioningData ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
                }`}
              >
                {adaptiveProtocols.map((protocol, i) => (
                  <div
                    key={`${activeDeviceId}-${profile}-${i}`}
                    className={`flex items-start gap-5 md:gap-8 py-4 border-t border-[#E5E2DC] first:border-t-0 md:[&:nth-child(2)]:border-t-0 group ${!isExpanding ? 'animate-fade-up' : ''}`}
                    style={{
                      animationDelay: !isInitialEntranceDone
                        ? (isDirectLoad ? `${240 + (i * 50)}ms` : `${720 + (i * 50)}ms`)
                        : `${i * 35}ms`
                    }}
                  >
                    <span className="font-mono text-[12px] font-medium text-[#8C8C8C] mt-0.5 shrink-0 w-5 tabular-nums">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <div className="flex flex-col gap-1">
                      <p className="font-sans font-semibold text-[14px] md:text-[15px] text-[#2A2A2A] leading-tight">
                        {protocol.title}
                      </p>
                      <p className="text-[13px] md:text-[14px] font-normal text-[#595959] leading-normal group-hover:text-[#2A2A2A] transition-colors duration-200">
                        {protocol.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SmoothHeight>

        </AnimateInView>

      </div>

      {/* Footer */}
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

      {/* Floating Back to Top Button */}
      <BackToTopButton heroId="rekomendasi-hero" />

    </div>
  )
}
