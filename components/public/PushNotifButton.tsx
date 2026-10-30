"use client"

import { useState, useEffect } from "react"

type PermissionState = "default" | "granted" | "denied" | "unsupported"

interface Props {
  initialSubscribed?: boolean
}

export default function PushNotifButton({ initialSubscribed }: Props) {
  const [permState, setPermState] = useState<PermissionState>(() => {
    if (typeof window !== "undefined") {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        return "unsupported"
      }
      if ("Notification" in window) {
        return Notification.permission as PermissionState
      }
    }
    return "default"
  })

  // Sinkronkan status langganan awal dari server prop, localStorage, atau cookie
  const [isSubscribed, setIsSubscribed] = useState<boolean>(() => {
    if (typeof initialSubscribed === "boolean") return initialSubscribed
    if (typeof window !== "undefined") {
      try {
        const local = localStorage.getItem("airq_push_subscribed")
        if (local !== null) return local === "true"
        return document.cookie.includes("airq_push_subscribed=true")
      } catch {
        return false
      }
    }
    return false
  })

  const [loading, setLoading] = useState(false)

  // Cek status izin dan pendaftaran subscription aktif di browser
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      return
    }

    const currentPerm = Notification.permission as PermissionState
    if (currentPerm !== permState) {
      setPermState(currentPerm)
    }

    if (currentPerm === "denied") {
      setIsSubscribed(false)
      try {
        localStorage.removeItem("airq_push_subscribed")
        document.cookie = "airq_push_subscribed=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT"
      } catch {}
      return
    }

    navigator.serviceWorker.ready
      .then((reg) => {
        reg.pushManager
          .getSubscription()
          .then((sub) => {
            const active = !!sub
            setIsSubscribed(active)
            if (active && sub) {
              try {
                localStorage.setItem("airq_push_subscribed", "true")
                document.cookie = "airq_push_subscribed=true; path=/; max-age=31536000; SameSite=Lax"
              } catch {}
              // Pastikan token langganan tersimpan di database backend
              fetch("/api/push/subscribe", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(sub.toJSON()),
              }).catch(() => {})
            } else {
              try {
                localStorage.removeItem("airq_push_subscribed")
                document.cookie = "airq_push_subscribed=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT"
              } catch {}
            }
          })
          .catch(() => {
            setIsSubscribed(false)
          })
      })
      .catch(() => {})
  }, [])

  const subscribe = async () => {
    if (loading) return
    setLoading(true)

    try {
      const registration = await navigator.serviceWorker.register("/sw.js")
      const permission = await Notification.requestPermission()
      setPermState(permission as PermissionState)

      if (permission !== "granted") {
        setLoading(false)
        return
      }

      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
      if (!vapidKey || vapidKey.startsWith("GANTI")) {
        console.warn("[push] VAPID public key belum dikonfigurasi.")
        setLoading(false)
        return
      }

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly:      true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      })

      await fetch("/api/push/subscribe", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(subscription.toJSON()),
      })

      setIsSubscribed(true)
      try {
        localStorage.setItem("airq_push_subscribed", "true")
        document.cookie = "airq_push_subscribed=true; path=/; max-age=31536000; SameSite=Lax"
      } catch {}
    } catch (err) {
      console.error("[push] Gagal subscribe:", err)
      setPermState(Notification.permission as PermissionState)
    } finally {
      setLoading(false)
    }
  }

  const unsubscribe = async () => {
    if (loading) return
    setLoading(true)

    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()

      if (subscription) {
        const endpoint = subscription.endpoint
        await subscription.unsubscribe()

        await fetch("/api/push/subscribe", {
          method:  "DELETE",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ endpoint }),
        }).catch(() => {})
      }

      setIsSubscribed(false)
      try {
        localStorage.removeItem("airq_push_subscribed")
        document.cookie = "airq_push_subscribed=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT"
      } catch {}
    } catch (err) {
      console.error("[push] Gagal unsubscribe:", err)
    } finally {
      setLoading(false)
    }
  }

  if (permState === "unsupported") return null

  if (permState === "denied") {
    return (
      <span className="relative inline-flex items-center font-mono text-[12px] md:text-[13px] font-normal tracking-wider text-[#8C8C8C] pb-0.5 cursor-default select-none whitespace-nowrap">
        Notifikasi diblokir
      </span>
    )
  }

  if (isSubscribed) {
    return (
      <button
        type="button"
        onClick={unsubscribe}
        disabled={loading}
        suppressHydrationWarning
        className="relative group inline-flex items-center font-mono text-[12px] md:text-[13px] font-semibold tracking-wider text-[#2A2A2A] hover:text-[#595959] transition-colors duration-300 pb-0.5 cursor-pointer disabled:opacity-50 select-none whitespace-nowrap"
      >
        <span suppressHydrationWarning>{loading ? "Memproses..." : "Notifikasi aktif"}</span>
        <span className="absolute left-0 bottom-0 w-full h-[1px] bg-[#595959] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out" />
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={subscribe}
      disabled={loading}
      suppressHydrationWarning
      className="relative group inline-flex items-center font-mono text-[12px] md:text-[13px] font-semibold tracking-wider text-[#2A2A2A] hover:text-[#595959] transition-colors duration-300 pb-0.5 cursor-pointer disabled:opacity-50 select-none whitespace-nowrap"
    >
      <span suppressHydrationWarning>{loading ? "Memproses..." : "Notifikasi nonaktif"}</span>
      <span className="absolute left-0 bottom-0 w-full h-[1px] bg-[#595959] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out" />
    </button>
  )
}

// Helper: konversi public key VAPID base64 ke Uint8Array

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64  = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const buffer  = new ArrayBuffer(rawData.length)
  const outputArray = new Uint8Array(buffer)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

