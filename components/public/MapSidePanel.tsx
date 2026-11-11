"use client"

import { useState, useEffect, useRef } from 'react'
import { Location, Device, AirQualityResultWithReading, IspuMode } from '@/types'
import { getStatusColorHex } from '@/lib/utils/colors'
import { X } from 'lucide-react'

interface RealtimeFuzzy {
  score: number
  status: string
}

interface Props {
  data: AirQualityResultWithReading | null
  location: Location | null
  device?: Device | null
  onClose: () => void
  isOpen: boolean
  ispuMode?: IspuMode
  realtimeFuzzy?: RealtimeFuzzy | null
}

export default function MapSidePanel({ data, location, device, onClose, isOpen, ispuMode = 'regulatory', realtimeFuzzy }: Props) {
  const useRealtime = ispuMode === 'realtime' && realtimeFuzzy != null
  const currentScore = useRealtime ? realtimeFuzzy?.score : data?.fuzzy_score
  const currentStatus = useRealtime ? (realtimeFuzzy?.status || 'Mengumpulkan data') : (data?.status || 'Mengumpulkan data')
  const currentScoreStr = currentStatus === 'Mengumpulkan data' || currentScore == null ? '--' : Number(currentScore).toFixed(0)

  const pm25Str = data?.sensor_readings?.pm25 != null ? Number(data.sensor_readings.pm25).toFixed(1) : '--'
  const coStr = data?.sensor_readings?.co != null ? Number(data.sensor_readings.co).toFixed(1) : '--'

  // State transisi halus untuk skor & status kualitas udara
  const [displayedScore, setDisplayedScore] = useState<string>(currentScoreStr)
  const [displayedStatus, setDisplayedStatus] = useState<string>(currentStatus)
  const [isTransitioningIspu, setIsTransitioningIspu] = useState(false)
  const ispuTimerRef = useRef<NodeJS.Timeout | null>(null)

  // State transisi halus untuk Nilai Parameter Polutan
  const [displayedPm25, setDisplayedPm25] = useState<string>(pm25Str)
  const [displayedCo, setDisplayedCo] = useState<string>(coStr)
  const [isTransitioningPollutants, setIsTransitioningPollutants] = useState(false)
  const pollutantTimerRef = useRef<NodeJS.Timeout | null>(null)

  const prevDeviceIdRef = useRef(device?.id)

  useEffect(() => {
    // Saat perangkat berganti, sinkronkan nilai langsung tanpa transisi ganda
    if (prevDeviceIdRef.current !== device?.id) {
      prevDeviceIdRef.current = device?.id
      if (ispuTimerRef.current) clearTimeout(ispuTimerRef.current)
      if (pollutantTimerRef.current) clearTimeout(pollutantTimerRef.current)
      setDisplayedScore(currentScoreStr)
      setDisplayedStatus(currentStatus)
      setDisplayedPm25(pm25Str)
      setDisplayedCo(coStr)
      setIsTransitioningIspu(false)
      setIsTransitioningPollutants(false)
      return
    }

    if (displayedScore === currentScoreStr && displayedStatus === currentStatus) return

    setIsTransitioningIspu(true)
    if (ispuTimerRef.current) clearTimeout(ispuTimerRef.current)
    ispuTimerRef.current = setTimeout(() => {
      setDisplayedScore(currentScoreStr)
      setDisplayedStatus(currentStatus)
      requestAnimationFrame(() => {
        setIsTransitioningIspu(false)
      })
    }, 180)
  }, [device?.id, currentScoreStr, currentStatus, displayedScore, displayedStatus, pm25Str, coStr])

  useEffect(() => {
    if (prevDeviceIdRef.current !== device?.id) return
    if (displayedPm25 === pm25Str && displayedCo === coStr) return

    setIsTransitioningPollutants(true)
    if (pollutantTimerRef.current) clearTimeout(pollutantTimerRef.current)
    pollutantTimerRef.current = setTimeout(() => {
      setDisplayedPm25(pm25Str)
      setDisplayedCo(coStr)
      requestAnimationFrame(() => {
        setIsTransitioningPollutants(false)
      })
    }, 180)
  }, [device?.id, pm25Str, coStr, displayedPm25, displayedCo])

  useEffect(() => {
    return () => {
      if (ispuTimerRef.current) clearTimeout(ispuTimerRef.current)
      if (pollutantTimerRef.current) clearTimeout(pollutantTimerRef.current)
    }
  }, [])

  if (!isOpen || !data) return null

  const locName = location?.name || device?.name || 'Stasiun'
  const colorHex = getStatusColorHex(displayedStatus)

  return (
    <div className="absolute top-4 right-4 w-[280px] bg-white border border-[#E8E5E0] flex flex-col z-[400] shadow-[0_4px_16px_rgba(0,0,0,0.06)] animate-slide-in-right"
      style={{ borderRadius: '6px' }}>

      <div className="px-4 py-3 flex items-center justify-between border-b border-[#E8E5E0]">
        <div className="min-w-0">
          <p className="font-mono text-[10px] tracking-[0.15em] text-[#A09890] uppercase">Stasiun</p>
          <h3 className="font-sans font-semibold text-[14px] text-[#1A1816] truncate leading-tight mt-0.5" title={locName}>
            {locName}
          </h3>
        </div>
        <button
          onClick={onClose}
          className="h-7 w-7 flex items-center justify-center text-[#A09890] hover:text-[#1A1816] hover:bg-[#F7F5F2] rounded transition-colors duration-150 shrink-0 ml-2"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="p-4 flex flex-col gap-4">

        <div className="flex flex-col">
          <p className="font-mono text-[10px] tracking-[0.15em] text-[#A09890] uppercase mb-0.5">SKOR</p>
          <div className={`flex items-end justify-between transition-all duration-200 ease-out ${
            isTransitioningIspu ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
          }`}>
            <span
              className="font-mono font-bold text-[52px] leading-none tracking-tighter transition-colors duration-300"
              style={{ color: colorHex }}
            >
              {displayedScore}
            </span>
            <span
              className="font-sans font-semibold text-[13px] pb-1 transition-colors duration-300"
              style={{ color: colorHex }}
            >
              {displayedStatus}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#E8E5E0]">
          {[
            { label: 'PM2.5', value: displayedPm25, unit: 'µg/m³' },
            { label: 'CO',    value: displayedCo,   unit: 'µg/m³' },
          ].map(p => (
            <div key={p.label} className="flex flex-col pt-2">
              <span className="font-mono text-[9px] tracking-[0.12em] text-[#A09890] uppercase">{p.label}</span>
              <span className={`font-mono text-[14px] font-semibold text-[#1A1816] leading-tight mt-0.5 transition-all duration-200 ease-out ${
                isTransitioningPollutants ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
              }`}>
                {p.value}
              </span>
              <span className="font-mono text-[9px] text-[#A09890]">{p.unit}</span>
            </div>
          ))}
        </div>

      </div>
    </div>
  )
}
