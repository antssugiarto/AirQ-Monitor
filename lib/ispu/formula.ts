import { AirQualityStatus } from '@/types'
import { ISPU_BREAKPOINTS, CO_PPM_TO_UGM3_FACTOR, IspuBreakpoint } from './constants'

export interface ParameterIspuResult {
  parameter: 'pm25' | 'co'
  concentration: number
  ispu: number
  category: AirQualityStatus
  colorName: string
  colorHex: string
}

export interface MasterIspuResult {
  masterIspu: number
  category: AirQualityStatus
  criticalPollutant: 'PM2.5' | 'CO'
  pm25: ParameterIspuResult
  co: ParameterIspuResult
}

/**
 * Konversi ppm CO ke µg/m³
 */
export function convertCoPpmToUgm3(ppm: number): number {
  return Number((ppm * CO_PPM_TO_UGM3_FACTOR).toFixed(1))
}

/**
 * Menghitung nilai ISPU untuk satu parameter (PM2.5 atau CO)
 * Berdasarkan Persamaan (1) Lampiran I Permen LHK No. P.14/MENLHK/SETJEN/KUM.1/7/2020:
 *
 * I = ((Ia - Ib) / (Xa - Xb)) * (Xx - Xb) + Ib
 */
export function calculateParameterISPU(
  parameter: 'pm25' | 'co',
  rawConcentration: number
): ParameterIspuResult {
  const xx = Math.max(0, rawConcentration)

  // Cari rentang batas pada tabel ISPU
  let match: IspuBreakpoint | null = null

  for (let i = 0; i < ISPU_BREAKPOINTS.length; i++) {
    const bp = ISPU_BREAKPOINTS[i]
    const xb = parameter === 'pm25' ? bp.pm25_xb : bp.co_xb
    const xa = parameter === 'pm25' ? bp.pm25_xa : bp.co_xa

    // Jika di batas terbawah atau berada di antara rentang
    if (i === 0 && xx <= xa) {
      match = bp
      break
    } else if (xx > xb && xx <= xa) {
      match = bp
      break
    }
  }

  // Jika melebihi batas maksimal tabel, gunakan rentang tertinggi
  if (!match) {
    match = ISPU_BREAKPOINTS[ISPU_BREAKPOINTS.length - 1]
  }

  const xb = parameter === 'pm25' ? match.pm25_xb : match.co_xb
  const xa = parameter === 'pm25' ? match.pm25_xa : match.co_xa
  const { ib, ia, category, colorName, colorHex } = match

  // Rumus Persamaan (1) dengan pembatasan skala resmi ISPU [0, 500]
  const ispuRaw = ((ia - ib) / (xa - xb)) * (xx - xb) + ib
  const ispu = Math.min(500, Math.max(0, Math.round(ispuRaw)))

  return {
    parameter,
    concentration: xx,
    ispu,
    category,
    colorName,
    colorHex,
  }
}

/**
 * Menghitung ISPU Utama (Maksimum) dan menentukan Parameter Pencemar Kritis
 * Sesuai Pasal 9 ayat (2f) dan Lampiran I Halaman 12–13 Permen LHK P.14/2020:
 * - ISPU Maksimum = max(ISPU PM2.5, ISPU CO)
 * - Parameter Pencemar Kritis = parameter dengan nilai ISPU tertinggi
 */
export function calculateMasterISPU(pm25_ugm3: number, co_ugm3: number): MasterIspuResult {
  const pm25Result = calculateParameterISPU('pm25', pm25_ugm3)
  const coResult   = calculateParameterISPU('co', co_ugm3)

  const isPm25Dominant = pm25Result.ispu >= coResult.ispu
  const masterIspu     = isPm25Dominant ? pm25Result.ispu : coResult.ispu
  const category       = isPm25Dominant ? pm25Result.category : coResult.category
  const criticalPollutant: 'PM2.5' | 'CO' = isPm25Dominant ? 'PM2.5' : 'CO'

  return {
    masterIspu,
    category,
    criticalPollutant,
    pm25: pm25Result,
    co: coResult,
  }
}
