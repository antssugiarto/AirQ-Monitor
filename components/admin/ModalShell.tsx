'use client'

import { useState, useEffect, useCallback, createContext, useContext } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

const ModalCloseContext = createContext<() => void>(() => {})
export const useModalClose = () => useContext(ModalCloseContext)

interface Props {
  title: string
  onClose: () => void
  children: React.ReactNode | ((closeModal: () => void) => React.ReactNode)
  wide?: boolean
}

export default function ModalShell({ title, onClose, children, wide }: Props) {
  const [mounted, setMounted]     = useState(false)
  const [isOpen, setIsOpen]       = useState(false)
  const [isClosing, setIsClosing] = useState(false)

  useEffect(() => {
    setMounted(true)
    const timer = setTimeout(() => setIsOpen(true), 20)
    return () => clearTimeout(timer)
  }, [])

  const handleClose = useCallback(() => {
    if (isClosing) return
    setIsClosing(true)
    setIsOpen(false)
    setTimeout(() => {
      onClose()
    }, 200)
  }, [isClosing, onClose])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleClose])

  if (!mounted) return null

  return createPortal(
    <ModalCloseContext.Provider value={handleClose}>
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center p-4 transition-all duration-200 ${
          isOpen
            ? 'bg-black/30 opacity-100 pointer-events-auto'
            : 'bg-black/0 opacity-0 pointer-events-none'
        }`}
        onClick={handleClose}
      >
        <div
          className={`bg-[#F7F5F2] border border-[#E5E2DC] w-full ${
            wide ? 'max-w-2xl' : 'max-w-md'
          } mx-4 overflow-hidden max-h-[90vh] flex flex-col transition-all duration-200 ${
            isOpen
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-3'
          }`}
          onClick={e => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E2DC] shrink-0">
            <h2 className="text-[14px] font-semibold text-[#2A2A2A]">{title}</h2>
            <button
              type="button"
              onClick={handleClose}
              className="text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors p-0.5"
              aria-label="Tutup modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Konten modal */}
          <div className="overflow-y-auto flex-1">
            {typeof children === 'function' ? children(handleClose) : children}
          </div>
        </div>
      </div>
    </ModalCloseContext.Provider>,
    document.body
  )
}
