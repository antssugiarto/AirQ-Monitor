"use client"

import { useState, useEffect } from 'react'
import { ArrowUp } from 'lucide-react'

interface Props {
  heroId?: string
}

export default function BackToTopButton({ heroId = 'hero-section' }: Props) {
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const heroEl = document.getElementById(heroId)

    if (heroEl && 'IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        ([entry]) => {
          // Tombol muncul ketika hero section sudah sepenuhnya keluar dari viewport
          setIsVisible(!entry.isIntersecting)
        },
        { threshold: 0 }
      )
      observer.observe(heroEl)
      return () => observer.disconnect()
    } else {
      // Fallback jika elemen atau IntersectionObserver tidak tersedia
      const handleScroll = () => {
        setIsVisible(window.scrollY > (window.innerHeight * 0.8))
      }
      window.addEventListener('scroll', handleScroll, { passive: true })
      return () => window.removeEventListener('scroll', handleScroll)
    }
  }, [heroId])

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    })
  }

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="Kembali ke atas"
      title="Kembali ke atas"
      className={`fixed bottom-6 right-6 md:bottom-8 md:right-8 z-40 w-10 h-10 md:w-11 md:h-11 rounded-full bg-[#2A2A2A] text-white shadow-[0_4px_12px_rgba(0,0,0,0.15)] flex items-center justify-center hover:bg-[#141414] active:scale-90 transition-all duration-300 ${
        isVisible
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-4 pointer-events-none'
      }`}
    >
      <ArrowUp className="h-4 w-4 md:h-5 md:w-5" />
    </button>
  )
}
