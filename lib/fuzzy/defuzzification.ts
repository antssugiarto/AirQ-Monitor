import { FUZZY_OUTPUT_SINGLETONS } from './config'

// Defuzzifikasi metode Weighted Average (COA dengan singleton output)
// Rumus: Σ(alpha × nilai_singleton) / Σ(alpha)
export function defuzzify(ruleOutputs: Record<string, number>): number {
  let numerator = 0
  let denominator = 0

  for (const [label, alpha] of Object.entries(ruleOutputs)) {
    const singleton = FUZZY_OUTPUT_SINGLETONS[label as keyof typeof FUZZY_OUTPUT_SINGLETONS]
    if (alpha > 0 && singleton !== undefined) {
      numerator += alpha * singleton
      denominator += alpha
    }
  }

  return denominator === 0 ? 0 : Number((numerator / denominator).toFixed(1))
}
