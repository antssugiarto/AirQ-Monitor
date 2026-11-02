// Masing-masing halaman publik mengatur layoutnya sendiri — tidak ada header/footer global
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
