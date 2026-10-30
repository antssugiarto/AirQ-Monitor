import { FuzzyRule } from './types'
import { IspuCategory } from '@/types'

// Peta tingkat keparahan (severity) untuk setiap label input
const SEVERITY: Record<IspuCategory, number> = {
  'Baik': 1,
  'Sedang': 2,
  'Tidak Sehat': 3,
  'Sangat Tidak Sehat': 4,
  'Berbahaya': 5,
}

const SEVERITY_TO_OUTPUT: Record<number, IspuCategory> = {
  1: 'Baik',
  2: 'Sedang',
  3: 'Tidak Sehat',
  4: 'Sangat Tidak Sehat',
  5: 'Berbahaya',
}

export const PM25_LABELS: IspuCategory[] = ['Baik', 'Sedang', 'Tidak Sehat', 'Sangat Tidak Sehat', 'Berbahaya']
export const CO_LABELS: IspuCategory[]   = ['Baik', 'Sedang', 'Tidak Sehat', 'Sangat Tidak Sehat', 'Berbahaya']

// Basis Aturan Mamdani 5x5 = 25 Rules
// Berdasarkan prinsip Parameter Pencemar Kritis Permen LHK P.14/2020:
// Output = max(tingkat PM2.5, tingkat CO)
export const rules: FuzzyRule[] = []
let ruleId = 1

for (const pm of PM25_LABELS) {
  for (const co of CO_LABELS) {
    const maxSeverity = Math.max(SEVERITY[pm], SEVERITY[co])
    rules.push({
      id: `R${ruleId++}`,
      outputLabel: SEVERITY_TO_OUTPUT[maxSeverity],
      // Implikasi Mamdani: AND = MIN derajat keanggotaan antecedent
      condition: (inputs) => Math.min(inputs.pm25[pm] ?? 0, inputs.co[co] ?? 0),
    })
  }
}


