import { evaluateMamdani, DetailedMamdaniResult } from './mamdani'

export * from './types'
export * from './config'
export * from './membership'
export * from './rules'
export * from './defuzzification'
export * from './mamdani'

/**
 * Fungsi evaluasi kualitas udara utama menggunakan Sistem Inferensi Fuzzy Mamdani
 * Terkalibrasi dengan Peraturan Menteri LHK No. 14 Tahun 2020
 *
 * @param pm25 Konsentrasi PM2.5 dalam µg/m³
 * @param co Konsentrasi CO dalam µg/m³
 */
export function evaluateAirQuality(pm25: number, co: number): DetailedMamdaniResult {
  return evaluateMamdani({ pm25, co })
}
