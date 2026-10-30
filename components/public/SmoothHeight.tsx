"use client"

import React, { useEffect, useRef, useState } from 'react'

export default function SmoothHeight({ children, className = '' }: { children: React.ReactNode, className?: string }) {
  const contentRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | 'auto'>('auto')
  const [isTransitioning, setIsTransitioning] = useState(false)
  const prevHeightRef = useRef<number | 'auto'>('auto')
  const timerRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    if (!contentRef.current) return

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const newHeight = Math.round(entry.contentRect.height)
        if (prevHeightRef.current !== 'auto' && prevHeightRef.current !== newHeight) {
          setIsTransitioning(true)
          if (timerRef.current) clearTimeout(timerRef.current)
          timerRef.current = setTimeout(() => {
            setIsTransitioning(false)
          }, 320)
        }
        prevHeightRef.current = newHeight
        setHeight(newHeight)
      }
    })

    resizeObserver.observe(contentRef.current)

    return () => {
      resizeObserver.disconnect()
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  return (
    <div
      className={`transition-[height] duration-300 ease-out overflow-hidden ${className}`}
      style={{ height: height === 'auto' ? 'auto' : `${height}px` }}
    >
      <div ref={contentRef} className="flex flex-col">
        {children}
      </div>
    </div>
  )
}
