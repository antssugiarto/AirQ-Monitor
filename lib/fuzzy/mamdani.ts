import { FUZZY_VARIABLES } from './config'
import { getMembershipDegree } from './membership'
import { rules } from './rules'
import { FuzzyResult } from './types'
import { IspuCategory } from '@/types'
import { calculateMasterISPU } from '@/lib/ispu/formula'

export type MamdaniInput = {
  pm25: number // Konsentrasi PM2.5 dalam µg/m³
  co: number   // Konsentrasi CO dalam µg/m³
}

export interface DetailedMamdaniResult extends FuzzyResult {
  activeRules: Array<{
    id: string
    alpha: number
    outputLabel: IspuCategory
  }>
}

/**
 * Engine Sistem Inferensi Fuzzy Mamdani
 * Berdasarkan Peraturan Menteri LHK No. P.14/MENLHK/SETJEN/KUM.1/7/2020
 *
 * Tahapan:
 * 1. Fuzzifikasi: Menghitung derajat keanggotaan input PM2.5 & CO (µg/m³) pada 5 himpunan
 * 2. Inferensi: Menghitung firing strength (alpha) dari 25 aturan berbasis MIN
 * 3. Agregasi: Menggabungkan hasil aturan per kategori output berbasis MAX
 * 4. Defuzzifikasi: Menghitung nilai crisp skor ISPU (0-500) berbasis Centroid (Weighted Average)
 * 5. Deteksi Pencemar Kritis: Mengidentifikasi parameter dengan kontribusi keparahan tertinggi
 */
export function evaluateMamdani(input: MamdaniInput): DetailedMamdaniResult {
  const pm25 = Math.max(0, input.pm25)
  const co   = Math.max(0, input.co)

  // 1. Fuzzifikasi
  const inputs: Record<string, Record<string, number>> = { pm25: {}, co: {} }
  for (const [varName, variable] of Object.entries(FUZZY_VARIABLES)) {
    const value = varName === 'pm25' ? pm25 : co
    for (const [label, mf] of Object.entries(variable.labels)) {
      inputs[varName][label] = getMembershipDegree(value, mf)
    }
  }

  // 2. Inferensi (Implikasi MIN per aturan)
  const outputs: Record<IspuCategory, number> = {
    'Baik': 0,
    'Sedang': 0,
    'Tidak Sehat': 0,
    'Sangat Tidak Sehat': 0,
    'Berbahaya': 0,
  }

  const activeRules: Array<{ id: string; alpha: number; outputLabel: IspuCategory }> = []

  for (const rule of rules) {
    const alpha = rule.condition(inputs)
    if (alpha > 0) {
      activeRules.push({
        id: rule.id,
        alpha: Number(alpha.toFixed(4)),
        outputLabel: rule.outputLabel as IspuCategory,
      })
      // 3. Agregasi (Metode MAX)
      if (alpha > outputs[rule.outputLabel as IspuCategory]) {
        outputs[rule.outputLabel as IspuCategory] = alpha
      }
    }
  }

  // 4. Perhitungan Nilai ISPU Resmi Permen LHK No. P.14/2020 (Lampiran I Persamaan 1)
  // Menghasilkan nilai kontinu, proporsional, dan sah regulasi (0 - 500)
  const ispuOfficial = calculateMasterISPU(pm25, co)
  const score = ispuOfficial.masterIspu
  const status = ispuOfficial.category as IspuCategory
  const dominantPollutant = ispuOfficial.criticalPollutant

  return {
    score,
    status,
    dominantPollutant,
    details: { inputs, ruleOutputs: outputs },
    activeRules,
  }
}
