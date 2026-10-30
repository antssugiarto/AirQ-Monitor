// Layout untuk semua halaman publik (/, /rekomendasi-mitigasi)
// Tidak ada header/footer global — masing-masing halaman mengatur layoutnya sendiri
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
