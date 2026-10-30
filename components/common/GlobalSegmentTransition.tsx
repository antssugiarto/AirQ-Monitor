"use client"

import { useEffect, useState, useRef, useCallback } from 'react'
import { usePathname } from 'next/navigation'
import BrandLoading from '@/components/common/BrandLoading'

export type AppSegment = 'public' | 'auth' | 'admin'

const TRANSITION_MIN_DURATION = 500 // Durasi minimal loading tampil sebagai transisi (ms)
const FADE_OUT_DURATION = 200        // Durasi fade-out saat halaman tujuan tampil (ms)

export function getAppSegment(pathname: string | null | undefined): AppSegment {
  if (!pathname) return 'public'
  const clean = pathname.split('?')[0].split('#')[0].toLowerCase().replace(/\/+$/, '') || '/'

  if (
    clean === '/admin' ||
    clean.startsWith('/admin/') ||
    clean === '/beranda' ||
    clean.startsWith('/beranda/')
  ) {
    return 'admin'
  }

  if (
    clean === '/login' ||
    clean.startsWith('/login/') ||
    clean === '/lupa-password' ||
    clean.startsWith('/lupa-password/') ||
    clean === '/reset-password' ||
    clean.startsWith('/reset-password/') ||
    clean === '/auth' ||
    clean.startsWith('/auth/')
  ) {
    return 'auth'
  }

  return 'public'
}

export function triggerSegmentTransition() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app:segment-transition-trigger'))
  }
}

export default function GlobalSegmentTransition() {
  const pathname = usePathname()
  const [mounted, setMounted] = useState(false)
  const [isVisible, setIsVisible] = useState(false)
  const [isFading, setIsFading] = useState(false)

  const overlayRef = useRef<HTMLDivElement>(null)
  const currentSegmentRef = useRef<AppSegment>('public')
  const targetSegmentRef = useRef<AppSegment | null>(null)
  const isTransitioningRef = useRef<boolean>(false)
  const transitionStartRef = useRef<number>(0)
  const hideTimerRef = useRef<NodeJS.Timeout | null>(null)
  const fadeTimerRef = useRef<NodeJS.Timeout | null>(null)
  const safetyTimerRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    setMounted(true)
    currentSegmentRef.current = getAppSegment(window.location.pathname)
  }, [])

  const startTransition = useCallback((targetSegment?: AppSegment) => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
    if (fadeTimerRef.current) {
      clearTimeout(fadeTimerRef.current)
      fadeTimerRef.current = null
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current)
      safetyTimerRef.current = null
    }

    if (targetSegment) {
      targetSegmentRef.current = targetSegment
    }

    isTransitioningRef.current = true
    transitionStartRef.current = Date.now()

    if (overlayRef.current) {
      overlayRef.current.style.display = 'block'
      overlayRef.current.style.opacity = '1'
      overlayRef.current.style.pointerEvents = 'auto'
    }

    setIsVisible(true)
    setIsFading(false)

    safetyTimerRef.current = setTimeout(() => {
      finishTransition(true)
    }, 4000)
  }, [])

  const finishTransition = useCallback((immediate = false) => {
    if (!isTransitioningRef.current) return

    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current)

    const elapsed = Date.now() - transitionStartRef.current
    const remaining = immediate ? 0 : Math.max(0, TRANSITION_MIN_DURATION - elapsed)

    hideTimerRef.current = setTimeout(() => {
      if (overlayRef.current) {
        overlayRef.current.style.opacity = '0'
        overlayRef.current.style.pointerEvents = 'none'
      }
      setIsFading(true)

      fadeTimerRef.current = setTimeout(() => {
        if (overlayRef.current) {
          overlayRef.current.style.display = 'none'
        }
        isTransitioningRef.current = false
        targetSegmentRef.current = null
        setIsVisible(false)
        setIsFading(false)
        if (safetyTimerRef.current) {
          clearTimeout(safetyTimerRef.current)
          safetyTimerRef.current = null
        }
      }, FADE_OUT_DURATION)
    }, remaining)
  }, [])

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const link = (e.target as HTMLElement).closest('a')
      if (!link) return
      const href = link.getAttribute('href')
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return
      if (link.target && link.target !== '_self') return

      try {
        const targetUrl = new URL(href, window.location.href)
        if (targetUrl.origin === window.location.origin) {
          const targetSegment = getAppSegment(targetUrl.pathname)
          const currentSegment = currentSegmentRef.current
          if (targetSegment !== currentSegment) {
            startTransition(targetSegment)
          }
        }
      } catch {}
    }

    window.addEventListener('click', handleClick, true)
    return () => window.removeEventListener('click', handleClick, true)
  }, [startTransition])

  useEffect(() => {
    const handlePopState = () => {
      const targetSegment = getAppSegment(window.location.pathname)
      const currentSegment = currentSegmentRef.current

      if (targetSegment !== currentSegment) {
        startTransition(targetSegment)
      }
    }

    window.addEventListener('popstate', handlePopState, true)
    return () => window.removeEventListener('popstate', handlePopState, true)
  }, [startTransition])

  useEffect(() => {
    const handleManual = () => {
      startTransition()
    }
    window.addEventListener('app:segment-transition-trigger', handleManual)
    return () => window.removeEventListener('app:segment-transition-trigger', handleManual)
  }, [startTransition])

  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        const currentSegment = getAppSegment(window.location.pathname)
        if (currentSegment !== currentSegmentRef.current) {
          currentSegmentRef.current = currentSegment
          startTransition(currentSegment)
          finishTransition()
        }
      }
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [startTransition, finishTransition])

  useEffect(() => {
    const newSegment = getAppSegment(pathname)
    const prevSegment = currentSegmentRef.current

    if (newSegment !== prevSegment) {
      currentSegmentRef.current = newSegment

      if (newSegment === 'public') {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
        })
      }

      if (!isTransitioningRef.current) {
        startTransition(newSegment)
      }
      finishTransition()
    } else if (isTransitioningRef.current && targetSegmentRef.current === newSegment) {
      if (newSegment === 'public') {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
        })
      }
      finishTransition()
    }
  }, [pathname, startTransition, finishTransition])

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
      if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current)
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current)
    }
  }, [])

  if (!mounted) return null

  return (
    <div
      ref={overlayRef}
      id="global-segment-transition"
      className="fixed inset-0 z-[99999] transition-opacity duration-200"
      style={{
        display: isVisible ? 'block' : 'none',
        opacity: isVisible ? (isFading ? 0 : 1) : 0,
        pointerEvents: isVisible && !isFading ? 'auto' : 'none',
        willChange: 'opacity',
      }}
      aria-hidden={!isVisible}
    >
      <BrandLoading fullScreen={true} />
    </div>
  )
}
