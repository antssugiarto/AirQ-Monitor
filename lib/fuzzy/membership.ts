import { MembershipFunction } from './types'

// Fungsi segitiga: nilai 1 di titik puncak b, turun ke 0 di a dan c
export function calculateTriangle(x: number, [a, b, c]: [number, number, number]): number {
  if (x <= a || x >= c) return 0
  if (x === b) return 1
  if (x < b) return (x - a) / (b - a)
  return (c - x) / (c - b)
}

// Fungsi trapesium: mendukung trapesium umum, bahu kiri (a === b), dan bahu kanan (c === d)
export function calculateTrapezoid(x: number, [a, b, c, d]: [number, number, number, number]): number {
  if (x < a) return a === b ? 1 : 0
  if (x >= b && x <= c) return 1
  if (x < b) return a === b ? 1 : (x - a) / (b - a)
  if (x <= d) return c === d ? 1 : (d - x) / (d - c)
  return c === d ? 1 : 0
}

// Menghitung derajat keanggotaan berdasarkan tipe fungsi yang dipilih
export function getMembershipDegree(x: number, mf: MembershipFunction): number {
  switch (mf.type) {
    case 'triangle':  return calculateTriangle(x, mf.params)
    case 'trapezoid': return calculateTrapezoid(x, mf.params)
    case 'singleton': return x === mf.params[0] ? 1 : 0
    default:          return 0
  }
}
