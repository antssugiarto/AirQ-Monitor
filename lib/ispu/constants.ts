import { AirQualityStatus } from '@/types'

/**
 * Konversi Satuan Gas CO:
 * Berdasarkan berat molekul CO = 28.01 g/mol pada kondisi standar ambient (25°C, 1 atm, Vm = 24.45 L/mol):
 * 1 ppm CO = (28.01 / 24.45) * 1000 ≈ 1145.6 µg/m³
 */
export const CO_PPM_TO_UGM3_FACTOR = 1145.6

export interface IspuBreakpoint {
  ib: number       // ISPU batas bawah
  ia: number       // ISPU batas atas
  pm25_xb: number  // Konsentrasi PM2.5 batas bawah (µg/m³)
  pm25_xa: number  // Konsentrasi PM2.5 batas atas (µg/m³)
  co_xb: number    // Konsentrasi CO batas bawah (µg/m³)
  co_xa: number    // Konsentrasi CO batas atas (µg/m³)
  category: AirQualityStatus
  colorName: string
  colorHex: string
}

/**
 * Tabel Konversi Nilai Konsentrasi Parameter ISPU
 * Sumber: Lampiran I & II Peraturan Menteri LHK No. P.14/MENLHK/SETJEN/KUM.1/7/2020
 */
export const ISPU_BREAKPOINTS: IspuBreakpoint[] = [
  {
    ib: 0,
    ia: 50,
    pm25_xb: 0,
    pm25_xa: 15.5,
    co_xb: 0,
    co_xa: 4000,
    category: 'Baik',
    colorName: 'Hijau',
    colorHex: '#2E9A70',
  },
  {
    ib: 50,
    ia: 100,
    pm25_xb: 15.5,
    pm25_xa: 55.4,
    co_xb: 4000,
    co_xa: 8000,
    category: 'Sedang',
    colorName: 'Biru',
    colorHex: '#2563EB',
  },
  {
    ib: 100,
    ia: 200,
    pm25_xb: 55.4,
    pm25_xa: 150.4,
    co_xb: 8000,
    co_xa: 15000,
    category: 'Tidak Sehat',
    colorName: 'Kuning',
    colorHex: '#D97706',
  },
  {
    ib: 200,
    ia: 300,
    pm25_xb: 150.4,
    pm25_xa: 250.4,
    co_xb: 15000,
    co_xa: 30000,
    category: 'Sangat Tidak Sehat',
    colorName: 'Merah',
    colorHex: '#DC2626',
  },
  {
    ib: 300,
    ia: 500,
    pm25_xb: 250.4,
    pm25_xa: 500.0,
    co_xb: 30000,
    co_xa: 45000,
    category: 'Berbahaya',
    colorName: 'Hitam',
    colorHex: '#18181B',
  },
]
