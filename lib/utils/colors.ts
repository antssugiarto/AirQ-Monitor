// Kembalikan kode warna HEX berdasarkan status kualitas udara
// Sesuai Permen LHK No. P.14/MENLHK/SETJEN/KUM.1/7/2020 (Lampiran II):
// Baik = Hijau, Sedang = Biru, Tidak Sehat = Kuning, Sangat Tidak Sehat = Merah, Berbahaya = Hitam
export function getStatusColorHex(status: string): string {
  switch (status) {
    case 'Baik':               return '#2E9A70' // Hijau
    case 'Sedang':             return '#2563EB' // Biru
    case 'Tidak Sehat':        return '#D97706' // Kuning (Amber yang tajam & terbaca pada background terang)
    case 'Sangat Tidak Sehat': return '#DC2626' // Merah
    case 'Berbahaya':          return '#18181B' // Hitam
    case 'Perangkat Nonaktif': return '#DC2626' // Merah
    case 'Perangkat Bermasalah': return '#D97706' // Amber / Kuning
    case 'Mengumpulkan data':  return '#8C8C8C' // Abu-abu netral
    default:                   return '#8C8C8C' // Abu-abu
  }
}
