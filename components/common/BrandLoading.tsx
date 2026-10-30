"use client"

import { useEffect } from 'react'
import Image from 'next/image'

interface BrandLoadingProps {
  fullScreen?: boolean
}

export default function BrandLoading({ fullScreen = true }: BrandLoadingProps) {
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = 'AirQ Monitor'
    }
  }, [])

  return (
    <div
      className={`${
        fullScreen
          ? 'fixed inset-0 z-[9999] min-h-screen'
          : 'w-full h-full min-h-[60vh]'
      } bg-[#F7F5F2] flex flex-col items-center justify-center select-none`}
      role="status"
      aria-label="Loading"
    >
      {/* Top subtle progress line */}
      <div className="fixed top-0 left-0 right-0 h-[2px] bg-[#2A2A2A] z-[10000] animate-pulse" />

      {/* Center stationary logo with rotating circle around it */}
      <div className="relative flex items-center justify-center w-20 h-20 md:w-24 md:h-24 shrink-0">
        {/* Lingkaran luar yang berputar-putar (hanya garis hitam berputar tanpa jalur) */}
        <svg
          className="absolute inset-0 w-full h-full animate-brand-spin pointer-events-none"
          viewBox="0 0 100 100"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style={{ opacity: 1, display: 'block' }}
        >
          {/* Hanya garis hitam berputar */}
          <circle
            cx="50"
            cy="50"
            r="40"
            stroke="#1A1816"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray="65 190"
          />
        </svg>

        {/* Logo stasioner di tengah */}
        <div className="relative flex items-center justify-center w-8 h-8 md:w-9 md:h-9">
          <Image
            src="/blogo.png"
            alt="AirQ Monitor"
            width={36}
            height={36}
            className="w-full h-full object-contain"
            priority
          />
        </div>
      </div>
    </div>
  )
}
