import { FUZZY_OUTPUT_MF } from './config'
import { getMembershipDegree } from './membership'
import { IspuCategory } from '@/types'

/**
 * Defuzzifikasi metode Centroid (Center of Area / COA)
 * Menghitung titik berat luasan agregasi pada skala semesta ISPU [0, 500]
 * Formula: z* = Σ(z × μ_agg(z)) / Σ(μ_agg(z))
 */
export function defuzzify(ruleOutputs: Record<string, number>): number {
  let numerator = 0
  let denominator = 0

  // Diskritisasi integral Riemann dengan langkah Δz = 1 dari 0 hingga 500
  for (let z = 0; z <= 500; z += 1) {
    let aggregatedMu = 0

    for (const [label, alpha] of Object.entries(ruleOutputs)) {
      if (alpha > 0) {
        const mf = FUZZY_OUTPUT_MF[label as IspuCategory]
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
