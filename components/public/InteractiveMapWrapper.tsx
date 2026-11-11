"use client"

import dynamic from 'next/dynamic'
import { Location, Device, AirQualityResultWithReading, IspuMode } from '@/types'

const InteractiveMap = dynamic(() => import('./InteractiveMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full bg-[#F0EDE8] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="animate-spin h-5 w-5 border-2 border-[#E8E5E0] border-t-[#A09890] rounded-full" />
        <span className="font-mono text-[11px] tracking-wider text-[#A09890] uppercase">Memuat Peta...</span>
      </div>
    </div>
  )
})

interface Props {
  locations: Location[]
  devices: Device[]
  latestData: Map<string, AirQualityResultWithReading>
  onMarkerClick: (deviceId: string) => void
  activeDeviceId: string | null
  ispuMode?: IspuMode
  initialLastValidReadings?: Record<string, { deviceId: string; fuzzyScore: number; status: string; pm25: number; co: number; timestamp: string | null }>
}

export default function InteractiveMapWrapper(props: Props) {
  return <InteractiveMap {...props} />
}
