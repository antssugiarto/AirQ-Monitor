import { FuzzyVariable, MembershipFunction } from './types'
import { IspuCategory } from '@/types'

// Variabel input fuzzy berbasis standar Permen LHK No. 14 Tahun 2020
// Menggunakan partisi fuzzy kontinu yang tumpang-tindih (overlapping)
// agar defuzzifikasi centroid responsif dan tidak menghasilkan nilai statis/pukul rata
export const FUZZY_VARIABLES = {
  pm25: {
    name: 'PM2.5',
    labels: {
      'Baik':               { type: 'trapezoid', params: [0, 0, 0, 35.5] },
      'Sedang':             { type: 'triangle',  params: [0, 35.5, 102.9] },
      'Tidak Sehat':        { type: 'triangle',  params: [35.5, 102.9, 200.4] },
      'Sangat Tidak Sehat': { type: 'triangle',  params: [102.9, 200.4, 375.2] },
      'Berbahaya':          { type: 'trapezoid', params: [200.4, 375.2, 500.0, 500.0] },
    },
  },
  co: {
    name: 'Karbon Monoksida',
    labels: {
      'Baik':               { type: 'trapezoid', params: [0, 0, 0, 6000] },
      'Sedang':             { type: 'triangle',  params: [0, 6000, 11500] },
      'Tidak Sehat':        { type: 'triangle',  params: [6000, 11500, 22500] },
      'Sangat Tidak Sehat': { type: 'triangle',  params: [11500, 22500, 37500] },
      'Berbahaya':          { type: 'trapezoid', params: [22500, 37500, 45000, 45000] },
    },
  },
} as const satisfies Record<string, FuzzyVariable>

// Fungsi keanggotaan output pada semesta mutu udara (0–500) untuk defuzzifikasi
export const FUZZY_OUTPUT_MF: Record<IspuCategory, MembershipFunction> = {
  'Baik':               { type: 'trapezoid', params: [0, 0, 20, 50] },
  'Sedang':             { type: 'triangle',  params: [25, 75, 125] },
  'Tidak Sehat':        { type: 'triangle',  params: [75, 150, 225] },
  'Sangat Tidak Sehat': { type: 'triangle',  params: [175, 250, 325] },
  'Berbahaya':          { type: 'trapezoid', params: [275, 400, 500, 500] },
}

export function getStatusFromScore(score: number): IspuCategory {
  if (score <= 50)  return 'Baik'
  if (score <= 100) return 'Sedang'
  if (score <= 200) return 'Tidak Sehat'
  if (score <= 300) return 'Sangat Tidak Sehat'
  return 'Berbahaya'
}
