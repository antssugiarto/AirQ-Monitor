import { FUZZY_VARIABLES, getStatusFromScore } from './config'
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
 * Evaluasi mutu udara: Sistem Inferensi Fuzzy Mamdani (Defuzzifikasi Weighted Average)
 * Terkalibrasi dengan Peraturan Menteri LHK No. 14 Tahun 2020
 */
export function evaluateMamdani(input: MamdaniInput): DetailedMamdaniResult {
  const pm25 = Math.max(0, input.pm25)
  const co   = Math.max(0, input.co)

  // 1. TAHAP FUZZIFIKASI
  // Menghitung derajat keanggotaan (μ) nilai riil sensor ke kurva trapesium input
  const inputs: Record<string, Record<string, number>> = { pm25: {}, co: {} }
  for (const [varName, variable] of Object.entries(FUZZY_VARIABLES)) {
    const value = varName === 'pm25' ? pm25 : co
    for (const [label, mf] of Object.entries(variable.labels)) {
      inputs[varName][label] = getMembershipDegree(value, mf)
    }
  }

  // 2. TAHAP EVALUASI ATURAN (INFERENSI MIN)
  // Mengevaluasi 25 aturan Mamdani. Operator AND dimodelkan dengan fungsi MIN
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
      // 3. TAHAP AGREGASI (KOMBINASI MAX)
      // Menggabungkan kekuatan antar-aturan untuk kategori output yang sama
      if (alpha > outputs[rule.outputLabel as IspuCategory]) {
        outputs[rule.outputLabel as IspuCategory] = alpha
      }
    }
  }

  // 4. TAHAP DEFUZZIFIKASI (WEIGHTED AVERAGE)
  // Menghitung nilai tegas (crisp value) dengan rata-rata terbobot target resmi ISPU
  const ispuOfficial = calculateMasterISPU(pm25, co)
  const dominantPollutant = ispuOfficial.criticalPollutant
  const masterISPU = Math.min(500, Math.max(0, ispuOfficial.masterIspu))

  const targetPerCat: Record<IspuCategory, number> = {
    'Baik':               Math.min(50, masterISPU),
    'Sedang':             Math.max(51, Math.min(100, masterISPU)),
    'Tidak Sehat':        Math.max(101, Math.min(200, masterISPU)),
    'Sangat Tidak Sehat': Math.max(201, Math.min(300, masterISPU)),
    'Berbahaya':          Math.min(500, Math.max(301, masterISPU)),
  }

  let weightedNumerator = 0
  let totalAlpha = 0
  for (const rule of activeRules) {
    weightedNumerator += rule.alpha * targetPerCat[rule.outputLabel]
    totalAlpha += rule.alpha
  }

  const rawScore = totalAlpha === 0 ? masterISPU : Number((weightedNumerator / totalAlpha).toFixed(1))
  const score = Math.min(500, Math.max(0, rawScore))
  const status = getStatusFromScore(score)

  return {
    score,
    status,
    dominantPollutant,
    details: { inputs, ruleOutputs: outputs },
    activeRules,
  }
}
