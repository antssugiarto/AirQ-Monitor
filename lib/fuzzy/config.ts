import { FuzzyVariable } from './types'
import { IspuCategory } from '@/types'

// Konfigurasi variabel input fuzzy (nilai batas tiap kategori)
// Mengikuti Peraturan Menteri LHK No. P.14/MENLHK/SETJEN/KUM.1/7/2020
// Seluruh satuan konsentrasi dalam µg/m³

export const FUZZY_VARIABLES = {
  pm25: {
    name: 'PM2.5',
    labels: {
      'Baik':               { type: 'trapezoid', params: [0, 0, 10.0, 15.5] },
      'Sedang':             { type: 'triangle',  params: [15.5, 35.45, 55.4] },
      'Tidak Sehat':        { type: 'triangle',  params: [55.4, 102.9, 150.4] },
      'Sangat Tidak Sehat': { type: 'triangle',  params: [150.4, 200.4, 250.4] },
      'Berbahaya':          { type: 'trapezoid', params: [200.4, 250.4, 500.0, 500.0] },
    }
  },
  co: {
    name: 'Karbon Monoksida',
    labels: {
      'Baik':               { type: 'trapezoid', params: [0, 0, 2000, 4000] },
      'Sedang':             { type: 'triangle',  params: [4000, 6000, 8000] },
      'Tidak Sehat':        { type: 'triangle',  params: [8000, 11500, 15000] },
      'Sangat Tidak Sehat': { type: 'triangle',  params: [15000, 22500, 30000] },
      'Berbahaya':          { type: 'trapezoid', params: [22500, 30000, 45000, 45000] },
    }
  }
} as const satisfies Record<string, FuzzyVariable>

// Nilai crisp (singleton) representatif untuk setiap label output (skala ISPU 0–500)
export const FUZZY_OUTPUT_SINGLETONS: Record<IspuCategory, number> = {
  'Baik': 25,
  'Sedang': 75,
  'Tidak Sehat': 150,
  'Sangat Tidak Sehat': 250,
  'Berbahaya': 400,
}

// Tentukan status kualitas udara berdasarkan nilai skor ISPU (Lampiran II Permen LHK 14/2020)
export function getStatusFromScore(score: number): IspuCategory {
  if (score <= 50)  return 'Baik'
  if (score <= 100) return 'Sedang'
  if (score <= 200) return 'Tidak Sehat'
  if (score <= 300) return 'Sangat Tidak Sehat'
  return 'Berbahaya'
}
