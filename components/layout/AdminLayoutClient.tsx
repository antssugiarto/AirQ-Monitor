"use client"

import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import AdminSidebar from '@/components/layout/AdminSidebar'
import BrandLoading from '@/components/common/BrandLoading'
import DeviceNotifToast from '@/components/admin/DeviceNotifToast'
import { triggerSegmentTransition } from '@/components/common/GlobalSegmentTransition'
import { Menu } from 'lucide-react'

interface Props {
  children: React.ReactNode
  topbarRight: React.ReactNode
}

export default function AdminLayoutClient({ children, topbarRight }: Props) {
  const pathname = usePathname()
  const [isReady, setIsReady]             = useState(false)
  const [mobileOpen, setMobileOpen]       = useState(false)
  const [isCollapsed, setIsCollapsed]     = useState(false)
  const [isDesktopHidden, setIsHidden]    = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsReady(true)
    }, 450)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    const handlePopState = () => {
      const current = window.location.pathname
      if (!current.startsWith('/admin')) {
        setIsReady(false)
        triggerSegmentTransition()
      }
    }
    window.addEventListener('popstate', handlePopState, true)
    return () => window.removeEventListener('popstate', handlePopState, true)
  }, [])

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024)      { setIsCollapsed(false); setIsHidden(false) }
      else if (window.innerWidth >= 768)  { setIsCollapsed(true);  setIsHidden(false) }
      else                                { setIsHidden(true) }
    }
    handleResize()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    const closeMobile = () => { if (window.innerWidth >= 768) setMobileOpen(false) }
    window.addEventListener('resize', closeMobile)
    return () => window.removeEventListener('resize', closeMobile)
  }, [])

  // Pengecekan status perangkat offline setiap 5 detik saat halaman admin aktif
  useEffect(() => {
    const checkOffline = () => {
      fetch('/api/check-devices').catch(() => {})
    }
    checkOffline()
    const timer = setInterval(checkOffline, 5000)
    return () => clearInterval(timer)
  }, [])

  if (!isReady) {
    return <BrandLoading fullScreen={true} />
  }

  return (
    <div className="min-h-screen flex bg-[#F7F5F2]">

      {/* Sidebar desktop/tablet */}
      <AdminSidebar
        isCollapsed={isCollapsed}
        isHidden={isDesktopHidden}
        onToggleCollapse={() => setIsCollapsed(v => !v)}
      />

      {/* Sidebar overlay mobile */}
      <div className={`fixed inset-0 z-40 md:hidden transition-all duration-300 ${mobileOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}>
        <div
          className={`absolute inset-0 bg-black/30 transition-opacity duration-300 ${mobileOpen ? 'opacity-100' : 'opacity-0'}`}
          onClick={() => setMobileOpen(false)}
        />
        <div className={`absolute left-0 top-0 h-full z-50 transition-transform duration-300 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <AdminSidebar isCollapsed={false} onToggleCollapse={() => {}} isMobile onClose={() => setMobileOpen(false)} />
        </div>
      </div>

      {/* Konten utama */}
      <main className="flex-1 flex flex-col min-w-0">

        {/* Topbar */}
        <div className="h-14 md:h-16 flex items-center px-4 md:px-6 border-b border-[#E5E2DC] sticky top-0 z-30 bg-[#F7F5F2] justify-between shrink-0 gap-2 animate-fade-in delay-75">
          {/* Hamburger mobile */}
          <button
            className="md:hidden p-2 text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors"
            onClick={() => setMobileOpen(true)}
            aria-label="Buka menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex-1" />
          <div className="flex items-center gap-3 h-full">{topbarRight}</div>
        </div>

        {/* Halaman */}
        <div className="flex-1 overflow-y-auto flex flex-col">
          <div key={pathname} className="flex-1 p-4 md:p-6 lg:p-8 pb-8 md:pb-10 lg:pb-12 max-w-[1280px] w-full mx-auto animate-page-enter">
            {children}
          </div>

          {/* Footer */}
          <div className="border-t border-[#E5E2DC] bg-[#F0EDE8] shrink-0 animate-fade-in delay-150">
            <div className="max-w-[1280px] mx-auto px-6 lg:px-10 py-6 flex items-center justify-center">
              <span className="font-mono text-[11px] font-medium tracking-widest text-[#8C8C8C] uppercase">
                &copy; {new Date().getFullYear()} AirQ Monitor
              </span>
            </div>
          </div>
        </div>

      </main>

      {/* Realtime device notification popup */}
      <DeviceNotifToast />

    </div>
  )
}
