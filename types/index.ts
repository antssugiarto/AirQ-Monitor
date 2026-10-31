export type DeviceStatus = 'Aktif' | 'Nonaktif' | 'Bermasalah'
export type IspuCategory = 'Baik' | 'Sedang' | 'Tidak Sehat' | 'Sangat Tidak Sehat' | 'Berbahaya'
export type AirQualityStatus = IspuCategory | 'Mengumpulkan data'
export type Timeframe = '5s' | '1m' | '5m' | '30m' | '1h' | '1d' | '1w'
export type IspuMode = 'realtime' | 'regulatory'
export type NotificationChannel = 'email' | 'telegram' | 'push'

export interface Location {
  id: string
  name: string
  latitude: number | null
  longitude: number | null
  created_at: string
}

export interface Device {
  id: string
  name: string
  location_id: string | null
  is_active: boolean
  last_seen_at: string | null
  sensor_pm25_status?: 'Aktif' | 'Bermasalah' | null
  sensor_co_status?: 'Aktif' | 'Bermasalah' | null
  created_at: string
}

export interface SensorReading {
  id: string
  device_id: string
  pm25: number
  co: number
  created_at: string
}

export interface AirQualityResult {
  id: string
  reading_id: string
  device_id: string
  fuzzy_score: number
  status: AirQualityStatus
  dominant_pollutant: string | null
  created_at: string
}

export interface RecommendationCache {
  id: string
  result_id: string | null
  cache_key?: string | null
  ai_narrative: string | null
  recommendations: Record<string, string[]> | null
  protocols?: Record<string, Array<{ title: string; desc: string }>> | null
  health_risk_level: 'low' | 'medium' | 'high' | 'critical' | null
  created_at: string
}

export interface NotificationLog {
  id: string
  device_id: string | null
  air_quality_result_id: string | null
  channel: NotificationChannel
  status_triggered: DeviceStatus | null
  message: string
  is_success: boolean
  created_at: string
}

export interface PushSubscription {
  id: string
  endpoint: string
  p256dh: string
  auth: string
  created_at: string
}

export interface User {
  id: string
  username: string
  full_name: string
  email: string
  telegram_chat_id: string | null
  created_at: string
}

// Relasi hasil kualitas udara dengan pembacaan sensor dan perangkat
export interface AirQualityResultWithReading extends AirQualityResult {
  sensor_readings?: SensorReading | null
  devices?: (Device & { locations?: Location | null }) | null
}

// Profil sasaran untuk rekomendasi mitigasi AI
export type Profile = 'umum' | 'lansia' | 'anak' | 'pernapasan'

// Data rekomendasi AI terstruktur
export interface AiRecommendationData {
  narrative: string
  recommendations: Record<string, string[]>
  protocols?: Record<string, Array<{ title: string; desc: string }>>
  riskLevel?: 'low' | 'medium' | 'high' | 'critical'
}

// Ringkasan rata-rata bergerak 24 jam
export interface TwentyFourHourAverage {
  avgPm25: number
  avgCo: number
  sampleCount: number
  is24HourComplete: boolean
}

// Payload event broadcast WebSocket 'dashboard:realtime'
export interface RealtimeSensorPayload {
  deviceId: string
  reading?: SensorReading | null
  result: (AirQualityResult & { sensor_readings?: SensorReading | null }) | null
  realtimeResult?: {
    fuzzy_score: number
    status: AirQualityStatus
    dominant_pollutant: string | null
  } | null
  isHourlyRecalculated?: boolean
  status?: string
  twentyFourHourAverage?: TwentyFourHourAverage | null
  aiData?: AiRecommendationData | null
}

// Opsi pilihan perangkat pada komponen dropdown/simulator
export interface DeviceOption {
  id: string
  name: string
  is_active?: boolean
  sensor_pm25_status?: string | null
  sensor_co_status?: string | null
}
