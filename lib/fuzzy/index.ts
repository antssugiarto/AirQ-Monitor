import { evaluateMamdani } from './mamdani'
import { FuzzyResult } from './types'

export * from './types'
export * from './config'
export * from './membership'
export * from './rules'
export * from './defuzzification'
export * from './mamdani'

/**
 * Fungsi evaluasi kualitas udara utama menggunakan Sistem Inferensi Fuzzy Mamdani
 * Terkalibrasi dengan Peraturan Menteri LHK No. P.14/MENLHK/SETJEN/KUM.1/7/2020
 *
 * @param pm25 Konsentrasi PM2.5 dalam µg/m³
 * @param co Konsentrasi CO dalam µg/m³
 */
export function evaluateAirQuality(pm25: number, co: number): FuzzyResult {
  return evaluateMamdani({ pm25, co })
}
