import { FuzzyVariable, MembershipFunction } from './types'
import { IspuCategory } from '@/types'

// Variabel input fuzzy berbasis Tabel A Lampiran I Permen LHK No. 14 Tahun 2020
// Batas resmi regulasi dijadikan titik temu transisi (crossover mu = 0.5)
export const FUZZY_VARIABLES = {
  pm25: {
    name: 'PM2.5',
    labels: {
      'Baik':               { type: 'trapezoid', params: [0, 0, 13.5, 17.5] },
      'Sedang':             { type: 'trapezoid', params: [13.5, 17.5, 50.4, 60.4] },
      'Tidak Sehat':        { type: 'trapezoid', params: [50.4, 60.4, 140.4, 160.4] },
      'Sangat Tidak Sehat': { type: 'trapezoid', params: [140.4, 160.4, 235.4, 265.4] },
      'Berbahaya':          { type: 'trapezoid', params: [235.4, 265.4, 500.0, 500.0] },
    },
  },
  co: {
    name: 'Karbon Monoksida',
    labels: {
      'Baik':               { type: 'trapezoid', params: [0, 0, 3600, 4400] },
      'Sedang':             { type: 'trapezoid', params: [3600, 4400, 7200, 8800] },
      'Tidak Sehat':        { type: 'trapezoid', params: [7200, 8800, 13500, 16500] },
      'Sangat Tidak Sehat': { type: 'trapezoid', params: [13500, 16500, 27000, 33000] },
      'Berbahaya':          { type: 'trapezoid', params: [27000, 33000, 45000, 45000] },
    },
  },
} as const satisfies Record<string, FuzzyVariable>

// Fungsi keanggotaan output pada skala semesta ISPU (0–500) untuk defuzzifikasi
export const FUZZY_OUTPUT_MF: Record<IspuCategory, MembershipFunction> = {
  'Baik':               { type: 'trapezoid', params: [0, 0, 25, 50] },
  'Sedang':             { type: 'triangle',  params: [50, 75, 100] },
  'Tidak Sehat':        { type: 'triangle',  params: [100, 150, 200] },
  'Sangat Tidak Sehat': { type: 'triangle',  params: [200, 250, 300] },
  'Berbahaya':          { type: 'trapezoid', params: [300, 400, 500, 500] },
}

export function getStatusFromScore(score: number): IspuCategory {
  if (score <= 50)  return 'Baik'
  if (score <= 100) return 'Sedang'
  if (score <= 200) return 'Tidak Sehat'
  if (score <= 300) return 'Sangat Tidak Sehat'
  return 'Berbahaya'
}
