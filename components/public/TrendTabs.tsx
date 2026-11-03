"use client"

import { useState, useEffect, useRef } from 'react'
import dynamic from 'next/dynamic'
import { Lock, LockOpen } from 'lucide-react'
import { AirQualityResultWithReading, SensorReading, AirQualityStatus, IspuMode } from '@/types'
import { evaluateAirQuality } from '@/lib/fuzzy'
import { useIsClient } from '@/lib/utils'

const ReactECharts = dynamic(() => import('echarts-for-react'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[320px] flex items-center justify-center">
      <div className="animate-spin h-6 w-6 border-2 border-[#E8E5E0] border-t-[#1A1816] rounded-full" />
    </div>
  ),
})

interface HistoryPoint {
  id?: string
  device_id?: string
  pm25?: number
  co?: number
  created_at?: string
  recorded_at?: string
  fuzzy_score?: number
  status?: AirQualityStatus | string
  dominant_pollutant?: string | null
  sensor_readings?: SensorReading | null
}

interface Props {
  history: HistoryPoint[]
  liveReadings?: SensorReading[]
  deviceId?: string
  ispuMode?: IspuMode
}

const TIMEFRAMES = ['5s', '1m', '5m', '30m', '1h', '1d', '1w'] as const
const SHORT_TIMEFRAMES = ['5s', '1m', '5m', '30m'] as const
const TABS = ['ISPU', 'PM2.5', 'CO'] as const

export default function TrendTabs({ history, liveReadings = [], deviceId, ispuMode = 'realtime' }: Props) {
  const [activeTab, setActiveTab] = useState<typeof TABS[number]>('ISPU')
  const [timeframe, setTimeframe] = useState<typeof TIMEFRAMES[number]>(() => {
    return ispuMode === 'realtime' ? '5s' : '1h'
  })
  const [fromDateTime, setFromDateTime] = useState('')
  const [toDateTime, setToDateTime] = useState('')
  const [fetchedData, setFetchedData] = useState<HistoryPoint[]>([])
  const [loading, setLoading] = useState(false)
  const [chartKey, setChartKey] = useState(0)
  const [isChartTransitioning, setIsChartTransitioning] = useState(false)
  const chartTransitionTimerRef = useRef<NodeJS.Timeout | null>(null)

  const [indicatorStyle, setIndicatorStyle] = useState({ left: 0, width: 0 })
  const [indicatorTabStyle, setIndicatorTabStyle] = useState({ left: 0, width: 0 })
  const [isLocked, setIsLocked] = useState(true)
  const zoomRangeRef = useRef<{ start: number; end: number } | null>(null)
  const echartsInstanceRef = useRef<any>(null)
  const isClient = useIsClient()
  const timeframeTabsRef = useRef<HTMLDivElement>(null)
  const paramTabsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const update = () => {
      if (timeframeTabsRef.current && isClient) {
        const btn = timeframeTabsRef.current.querySelector('[data-active="true"]') as HTMLButtonElement
        if (btn) setIndicatorStyle({ left: btn.offsetLeft, width: btn.offsetWidth })
      }
    }
    const t = setTimeout(update, 40)
    window.addEventListener('resize', update)
    return () => { clearTimeout(t); window.removeEventListener('resize', update) }
  }, [timeframe, activeTab, isClient])

  useEffect(() => {
    const update = () => {
      if (paramTabsRef.current && isClient) {
        const btn = paramTabsRef.current.querySelector('[data-active="true"]') as HTMLButtonElement
        if (btn) setIndicatorTabStyle({ left: btn.offsetLeft, width: btn.offsetWidth })
      }
    }
    const t = setTimeout(update, 40)
    window.addEventListener('resize', update)
    return () => { clearTimeout(t); window.removeEventListener('resize', update) }
  }, [activeTab, isClient])

  const triggerFlowAnimation = () => setChartKey(prev => prev + 1)

  const handleTabChange = (tab: typeof TABS[number]) => {
    if (tab === activeTab) return
    setActiveTab(tab)
    setIsLocked(true)
    zoomRangeRef.current = null
    if (tab === 'ISPU') {
      setTimeframe(ispuMode === 'realtime' ? '5s' : '1h')
    } else {
      setTimeframe('5s')
    }
    triggerFlowAnimation()
  }

  const handleDataZoom = (evt: any) => {
    if (!evt) return
    let s: number | undefined
    let e: number | undefined

    if (typeof evt.start === 'number' && typeof evt.end === 'number') {
      s = evt.start
      e = evt.end
    } else if (Array.isArray(evt.batch) && evt.batch.length > 0) {
      if (typeof evt.batch[0].start === 'number') s = evt.batch[0].start
      if (typeof evt.batch[0].end === 'number') e = evt.batch[0].end
    }

    if (s !== undefined && e !== undefined) {
      zoomRangeRef.current = { start: s, end: e }
    }
  }

  useEffect(() => {
    if (activeTab !== 'ISPU') return
    const needsSwitch =
      (ispuMode === 'regulatory' && (SHORT_TIMEFRAMES as readonly string[]).includes(timeframe)) ||
      (ispuMode === 'realtime' && timeframe === '1h')
    if (!needsSwitch) return

    setIsChartTransitioning(true)
    if (chartTransitionTimerRef.current) clearTimeout(chartTransitionTimerRef.current)
    chartTransitionTimerRef.current = setTimeout(() => {
      setTimeframe(ispuMode === 'realtime' ? '5s' : '1h')
      setChartKey(prev => prev + 1)
      requestAnimationFrame(() => setIsChartTransitioning(false))
    }, 180)
  }, [ispuMode, activeTab])

  useEffect(() => {
    return () => { if (chartTransitionTimerRef.current) clearTimeout(chartTransitionTimerRef.current) }
  }, [])

  // Fetch semua timeframe dari API, termasuk 5s
  useEffect(() => {
    if (!deviceId) return
    let isMounted = true
    setFetchedData([])
    setLoading(true)

    const params = new URLSearchParams({ deviceId, timeframe })
    if (fromDateTime) {
      try {
        params.set('from', new Date(fromDateTime).toISOString())
      } catch {
        params.set('from', fromDateTime)
      }
    }
    if (toDateTime) {
      try {
        params.set('to', new Date(toDateTime).toISOString())
      } catch {
        params.set('to', toDateTime)
      }
    }

    fetch(`/api/history?${params.toString()}`)
      .then(async res => {
        if (!res.ok) return null
        const ct = res.headers.get('content-type')
        if (!ct?.includes('application/json')) return null
        return res.json().catch(() => null)
      })
      .then(data => {
        if (isMounted && data?.data) {
          setFetchedData(data.data)
          triggerFlowAnimation()
        }
      })
      .catch(() => {})
      .finally(() => { if (isMounted) setLoading(false) })

    return () => { isMounted = false }
  }, [timeframe, deviceId, fromDateTime, toDateTime])

  const isRealtime = timeframe === '5s'

  // Untuk 5s: merge live tail (belum masuk DB) dengan fetchedData
  const liveIspuPoints: HistoryPoint[] = liveReadings.map(r => {
    const fuzzy = evaluateAirQuality(Number(r.pm25) || 0, Number(r.co) || 0)
    return { ...r, fuzzy_score: fuzzy.score, status: fuzzy.status, dominant_pollutant: fuzzy.dominantPollutant }
  })

  let activeData: HistoryPoint[]
  if (fetchedData.length > 0) {
    if (isRealtime && liveReadings.length > 0) {
      const latestFetched = fetchedData[0]?.created_at || ''
      const newLive = liveReadings.filter(r => {
        const t = r.created_at || ''
        if (t <= latestFetched) return false
        if (toDateTime && new Date(t) > new Date(toDateTime)) return false
        if (fromDateTime && new Date(t) < new Date(fromDateTime)) return false
        return true
      })
      const newLiveWithFuzzy: HistoryPoint[] = newLive.map(r => {
        const fuzzy = evaluateAirQuality(Number(r.pm25) || 0, Number(r.co) || 0)
        return { ...r, fuzzy_score: fuzzy.score, status: fuzzy.status, dominant_pollutant: fuzzy.dominantPollutant }
      })
      activeData = [...newLiveWithFuzzy, ...fetchedData]
    } else {
      activeData = fetchedData
    }
  } else if (isRealtime && liveReadings.length > 0) {
    const filteredLive = liveReadings.filter(r => {
      const t = r.created_at || ''
      if (toDateTime && new Date(t) > new Date(toDateTime)) return false
      if (fromDateTime && new Date(t) < new Date(fromDateTime)) return false
      return true
    })
    activeData = activeTab === 'ISPU'
      ? filteredLive.map(r => {
          const fuzzy = evaluateAirQuality(Number(r.pm25) || 0, Number(r.co) || 0)
          return { ...r, fuzzy_score: fuzzy.score, status: fuzzy.status, dominant_pollutant: fuzzy.dominantPollutant }
        })
      : filteredLive
  } else {
    activeData = history
  }

  const reversed = [...activeData].reverse()

  const times = reversed.map(h => {
    const rawTime = h.created_at || h.recorded_at || ''
    const d = new Date(rawTime)
    if (timeframe === '1d' || timeframe === '1w') {
      return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
    }
    const dateStr = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
    const timeStr = timeframe === '5s'
      ? d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    return `${dateStr} ${timeStr}`
  })

  const tabConfig: Record<typeof TABS[number], { data: (number | null)[]; color: string }> = {
    'ISPU':  { data: reversed.map(h => (h.status === 'Mengumpulkan data' ? null : (h.fuzzy_score ?? 0))), color: '#1A1816' },
    'PM2.5': { data: reversed.map(h => (h.pm25 !== undefined ? h.pm25 : (h.sensor_readings?.pm25 ?? 0))), color: '#CA8A04' },
    'CO':    { data: reversed.map(h => (h.co !== undefined ? h.co : (h.sensor_readings?.co ?? 0))),       color: '#EA580C' },
  }

  const { data: dataPoints, color } = tabConfig[activeTab]

  // Tampilkan ~300 titik terakhir secara default jika data banyak
  const zoomStart = reversed.length > 300
    ? Math.max(0, Math.floor(100 - 30000 / reversed.length))
    : 0

  const activeZoomStart = isLocked ? zoomStart : (zoomRangeRef.current?.start ?? zoomStart)
  const activeZoomEnd = isLocked ? 100 : (zoomRangeRef.current?.end ?? 100)

  const handleToggleLock = () => {
    if (isLocked) {
      setIsLocked(false)
    } else {
      setIsLocked(true)
      zoomRangeRef.current = null
      if (echartsInstanceRef.current) {
        echartsInstanceRef.current.dispatchAction({
          type: 'dataZoom',
          start: zoomStart,
          end: 100,
        })
      }
    }
  }

  const option = {
    animation: true,
    animationDuration: 700,
    animationEasing: 'cubicOut',
    animationDurationUpdate: 0,
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#FFFFFF',
      borderColor: '#E8E5E0',
      borderWidth: 1,
      padding: [10, 14],
      textStyle: { color: '#1A1816', fontSize: 12, fontFamily: 'IBM Plex Mono, monospace' },
      extraCssText: 'border-radius: 4px; box-shadow: 0 2px 8px rgba(0,0,0,0.06);',
      formatter: (params: any) => {
        if (!params || !params.length) return ''
        const item = params[0]
        const dataIndex = item.dataIndex
        const point = reversed[dataIndex]
        const rawTime = point?.created_at || point?.recorded_at
        const d = rawTime ? new Date(rawTime) : null
        const dateStr = d
          ? d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
          : ''
        const timeStr = d
          ? d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
          : item.name
        const headerText = dateStr ? `${dateStr} · ${timeStr}` : timeStr

        const isIspu = activeTab === 'ISPU'
        const val = item.value != null
          ? (isIspu ? Math.round(Number(item.value)) : Number(item.value).toFixed(1))
          : '--'
        const unit = isIspu ? '' : ' µg/m³'
        const marker = `<span style="display:inline-block;margin-right:6px;border-radius:50%;width:8px;height:8px;background-color:${color};"></span>`

        return `
          <div style="font-family:'IBM Plex Mono', monospace;">
            <div style="color:#8C8C8C;font-size:11px;margin-bottom:6px;">${headerText}</div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;">
              <span style="display:inline-flex;align-items:center;color:#2A2A2A;font-size:12px;font-weight:500;">
                ${marker}${activeTab}
              </span>
              <span style="font-family:'IBM Plex Mono', monospace;font-weight:600;font-size:13px;color:#1A1816;">
                ${val}${unit}
              </span>
            </div>
          </div>
        `
      }
    },
    grid: { left: '0%', right: '0%', bottom: '18%', top: '8%', containLabel: true },
    dataZoom: [
      { type: 'inside', start: activeZoomStart, end: activeZoomEnd },
      {
        type: 'slider',
        show: true,
        start: activeZoomStart,
        end: activeZoomEnd,
        height: 20,
        bottom: 4,
        borderColor: 'transparent',
        backgroundColor: '#F7F5F2',
        fillerColor: 'rgba(26, 24, 22, 0.08)',
        handleStyle: { color: '#A09890', borderColor: '#A09890' },
        textStyle: { color: '#A09890', fontFamily: 'IBM Plex Mono, monospace', fontSize: 10 },
      }
    ],
    xAxis: {
      type: 'category',
      data: times,
      axisLine: { lineStyle: { color: '#E8E5E0' } },
      axisTick: { show: false },
      axisLabel: { color: '#A09890', fontSize: 11, margin: 12, fontFamily: 'IBM Plex Mono, monospace' }
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { type: 'dashed', color: '#F0EDE8', width: 1 } },
      axisLabel: { color: '#A09890', fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }
    },
    series: [{
      name: activeTab,
      type: 'line',
      smooth: 0.3,
      showSymbol: false,
      animation: true,
      animationDuration: 700,
      animationEasing: 'cubicOut',
      animationDurationUpdate: 0,
      lineStyle: { width: 2, color },
      areaStyle: {
        color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [{ offset: 0, color: `${color}20` }, { offset: 1, color: `${color}00` }]
        }
      },
      itemStyle: { color },
      data: dataPoints
    }]
  }

  return (
    <div className="flex flex-col gap-0">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E8E5E0]">
        <div>
          <p className="font-mono text-[12px] md:text-[13px] font-medium tracking-[0.2em] text-[#8C8C8C] uppercase mb-2">
            Tren Kualitas Udara
          </p>
          <p className="text-[15px] md:text-[17px] font-normal text-[#595959] leading-relaxed max-w-2xl">
            Riwayat fluktuasi indeks dan parameter polutan.
          </p>
        </div>

        <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
          {/* Timeframe selector */}
          <div className="flex items-center gap-0 relative" ref={timeframeTabsRef}>
            <div
              className={`absolute bottom-0 h-[2px] bg-[#1A1816] transition-all duration-300 ease-out z-10 pointer-events-none ${
                !isClient || indicatorStyle.width === 0 ? 'opacity-0' : 'opacity-100'
              }`}
              style={{ left: `${indicatorStyle.left}px`, width: `${indicatorStyle.width}px` }}
            />
            {TIMEFRAMES.map((tf) => {
              const isDisabled = activeTab === 'ISPU' && ispuMode === 'regulatory' && (SHORT_TIMEFRAMES as readonly string[]).includes(tf)
              const isActive = timeframe === tf
              return (
                <button
                  key={tf}
                  data-active={isActive}
                  disabled={isDisabled}
                  onClick={() => {
                    if (!isDisabled) {
                      setTimeframe(tf)
                      setIsLocked(true)
                      zoomRangeRef.current = null
                      triggerFlowAnimation()
                    }
                  }}
                  title={isDisabled ? 'Baku mutu ISPU regulasi dihitung berkala per 1 jam' : undefined}
                  className={`relative px-3 py-1.5 font-mono text-[11px] tracking-wider uppercase transition-colors duration-200 border-b-2 border-transparent ${
                    isDisabled
                      ? 'opacity-25 cursor-not-allowed text-[#A09890] pointer-events-none'
                      : isActive
                      ? 'text-[#1A1816] font-semibold cursor-pointer'
                      : 'text-[#A09890] hover:text-[#6B6560] cursor-pointer'
                  }`}
                >
                  {tf}
                </button>
              )
            })}
          </div>

          {/* Filter rentang waktu */}
          <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-[#595959]">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[10px] tracking-[0.15em] text-[#A09890] uppercase">Dari</span>
              <input
                type="datetime-local"
                value={fromDateTime}
                onChange={e => setFromDateTime(e.target.value)}
                className="font-mono text-[10px] text-[#595959] bg-transparent border-b border-[#E8E5E0] hover:border-[#A09890] focus:border-[#2A2A2A] focus:outline-none pb-px cursor-pointer"
                style={{ colorScheme: 'light' }}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[10px] tracking-[0.15em] text-[#A09890] uppercase">Sampai</span>
              <input
                type="datetime-local"
                value={toDateTime}
                onChange={e => setToDateTime(e.target.value)}
                className="font-mono text-[10px] text-[#595959] bg-transparent border-b border-[#E8E5E0] hover:border-[#A09890] focus:border-[#2A2A2A] focus:outline-none pb-px cursor-pointer"
                style={{ colorScheme: 'light' }}
              />
            </div>
            {(fromDateTime || toDateTime) && (
              <button
                type="button"
                onClick={() => {
                  setFromDateTime('')
                  setToDateTime('')
                }}
                title="Reset filter rentang waktu"
                className="font-mono text-[11px] text-[#A09890] hover:text-[#2A2A2A] transition-colors leading-none"
              >
                ×
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tab parameter & Tombol Kunci */}
      <div className="flex items-center justify-between pt-3 pb-4">
        <div className="flex items-center gap-0 relative" ref={paramTabsRef}>
          <div
            className={`absolute bottom-0 h-[2px] bg-[#1A1816] transition-all duration-300 ease-out z-10 pointer-events-none ${
              !isClient || indicatorTabStyle.width === 0 ? 'opacity-0' : 'opacity-100'
            }`}
            style={{ left: `${indicatorTabStyle.left}px`, width: `${indicatorTabStyle.width}px` }}
          />
          {TABS.map(tab => (
            <button
              key={tab}
              data-active={activeTab === tab}
              onClick={() => handleTabChange(tab)}
              className={`px-4 py-2 font-mono text-[12px] tracking-wider uppercase transition-colors duration-200 cursor-pointer ${
                activeTab === tab
                  ? 'text-[#1A1816] font-semibold'
                  : 'text-[#A09890] hover:text-[#6B6560]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Tombol Kunci Riwayat */}
        <button
          type="button"
          onClick={handleToggleLock}
          title={
            isLocked
              ? 'Terkunci ke data terbaru (klik untuk bebas scroll riwayat)'
              : 'Kunci terbuka (klik untuk kembali ke data terbaru)'
          }
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono tracking-wider transition-all duration-150 cursor-pointer rounded-sm border ${
            isLocked
              ? 'border-[#1A1816] text-[#1A1816] bg-[#1A1816]/[0.04] hover:bg-[#1A1816]/[0.08]'
              : 'border-[#E8E5E0] text-[#8C8C8C] hover:text-[#1A1816] hover:border-[#A09890] bg-transparent'
          }`}
        >
          {isLocked ? (
            <Lock className="w-3 h-3 text-[#1A1816]" />
          ) : (
            <LockOpen className="w-3 h-3 text-[#8C8C8C]" />
          )}
          <span className="text-[10px] uppercase font-mono tracking-widest hidden sm:inline">
            {isLocked ? 'Terkunci' : 'Bebas'}
          </span>
        </button>
      </div>

      {/* Chart */}
      <div className={`w-full relative transition-all duration-200 ease-out ${
        isChartTransitioning ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
      }`}>
        {loading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#F7F5F2]/70">
            <div className="animate-spin h-6 w-6 border-2 border-[#E8E5E0] border-t-[#1A1816] rounded-full" />
          </div>
        )}
        <ReactECharts
          key={`${activeTab}_${timeframe}_${chartKey}`}
          option={option}
          notMerge={true}
          onChartReady={instance => { echartsInstanceRef.current = instance }}
          onEvents={{ datazoom: handleDataZoom }}
          style={{ height: '300px', width: '100%' }}
        />
      </div>

    </div>
  )
}
