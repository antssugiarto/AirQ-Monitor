import { FUZZY_VARIABLES, FUZZY_OUTPUT_MF, getStatusFromScore } from './config'
import { getMembershipDegree } from './membership'
import { rules } from './rules'
import { FuzzyResult } from './types'
import { IspuCategory } from '@/types'

export type MamdaniInput = {
  pm25: number // Konsentrasi PM2.5 (µg/m³)
  co: number   // Konsentrasi CO (µg/m³)
}

export interface DetailedMamdaniResult extends FuzzyResult {
  activeRules: Array<{
    id: string
    alpha: number
    outputLabel: IspuCategory
  }>
}

const SEVERITY_LEVEL: Record<IspuCategory, number> = {
  'Baik': 1,
  'Sedang': 2,
  'Tidak Sehat': 3,
  'Sangat Tidak Sehat': 4,
  'Berbahaya': 5,
}

// Menentukan polutan kritis murni dari tingkat keparahan variabel fuzzy
function determineDominantPollutant(
  pm25: number,
  co: number,
  inputs: Record<string, Record<string, number>>
): 'PM2.5' | 'CO' {
  let maxPmSev = 1
  for (const [label, deg] of Object.entries(inputs.pm25)) {
    if (deg > 0 && SEVERITY_LEVEL[label as IspuCategory] > maxPmSev) {
      maxPmSev = SEVERITY_LEVEL[label as IspuCategory]
    }
  }

  let maxCoSev = 1
  for (const [label, deg] of Object.entries(inputs.co)) {
    if (deg > 0 && SEVERITY_LEVEL[label as IspuCategory] > maxCoSev) {
      maxCoSev = SEVERITY_LEVEL[label as IspuCategory]
    }
  }

  if (maxPmSev > maxCoSev) return 'PM2.5'
  if (maxCoSev > maxPmSev) return 'CO'

  // Jika tingkat keparahan sama, bandingkan rasio relatif terhadap batas atas semesta
  return (pm25 / 500) >= (co / 45000) ? 'PM2.5' : 'CO'
}

// Defuzzifikasi Centroid (Center of Area) pada semesta [0, 500]
function defuzzifyCentroid(ruleOutputs: Record<IspuCategory, number>): number {
  let numerator = 0
  let denominator = 0

  for (let z = 0; z <= 500; z += 1) {
    let aggregatedMu = 0

    for (const [label, alpha] of Object.entries(ruleOutputs) as [IspuCategory, number][]) {
      if (alpha > 0) {
        const mf = FUZZY_OUTPUT_MF[label]
        if (mf) {
          const muZ = getMembershipDegree(z, mf)
          const clipped = Math.min(alpha, muZ)
          if (clipped > aggregatedMu) {
            aggregatedMu = clipped
          }
        }
      }
    }

    if (aggregatedMu > 0) {
      numerator += z * aggregatedMu
      denominator += aggregatedMu
    }
  }

  return denominator === 0 ? 0 : Number((numerator / denominator).toFixed(1))
}

// Evaluasi mutu udara: Sistem Inferensi Fuzzy Mamdani (Defuzzifikasi Centroid)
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

  // 2. Evaluasi Aturan (Inferensi MIN)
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
      // 3. Agregasi (Kombinasi MAX)
      if (alpha > outputs[rule.outputLabel as IspuCategory]) {
        outputs[rule.outputLabel as IspuCategory] = alpha
      }
    }
  }

  // 4. Defuzzifikasi (Centroid / Center of Area)
  const rawScore = defuzzifyCentroid(outputs)
  const score = Math.min(500, Math.max(0, rawScore))
  const status = getStatusFromScore(score)
  const dominantPollutant = determineDominantPollutant(pm25, co, inputs)

  return {
    score,
    status,
    dominantPollutant,
    details: { inputs, ruleOutputs: outputs },
    activeRules,
  }
}
