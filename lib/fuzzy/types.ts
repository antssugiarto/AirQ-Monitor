export type FuzzyVariable = {
  name: string
  labels: Record<string, MembershipFunction>
}

export type MembershipFunction =
  | { type: 'triangle';  params: [number, number, number] }
  | { type: 'trapezoid'; params: [number, number, number, number] }
  | { type: 'singleton'; params: [number] }

export type FuzzyRule = {
  id: string
  condition: (inputs: Record<string, Record<string, number>>) => number
  outputLabel: string
}

export type FuzzyResult = {
  score: number
  status: string
  dominantPollutant: string
  details: {
    inputs: Record<string, Record<string, number>>
    ruleOutputs: Record<string, number>
    centroidScore?: number
  }
  activeRules?: Array<{
    id: string
    alpha: number
    outputLabel: string
  }>
}
