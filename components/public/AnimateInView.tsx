"use client"

import React, { useEffect, useRef, useState } from 'react'

interface Props {
  children: React.ReactNode
  className?: string
  animationClass?: string
  delay?: string
  threshold?: number
  once?: boolean
  style?: React.CSSProperties
}


export default function AnimateInView({
  children,
  className = '',
  animationClass = 'animate-fade-up',
  delay,
  threshold = 0.1,
  once = true,
  style,
}: Props) {
  const [inView, setInView] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true)
          if (once && ref.current) {
            observer.unobserve(ref.current)
          }
        } else if (!once) {
          setInView(false)
        }
      },
      { threshold }
    )

    if (ref.current) {
      observer.observe(ref.current)
    }

    return () => observer.disconnect()
  }, [threshold, once])

  return (
    <div
      ref={ref}
      className={`${className} ${inView ? animationClass : 'opacity-0'}`}
      style={delay ? { animationDelay: delay, ...style } : style}
    >
      {children}
    </div>
  )
}

