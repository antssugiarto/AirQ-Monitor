// Service Worker untuk Web Push Notification
// File ini harus ada di public/sw.js

self.addEventListener('push', function (event) {
  if (!event.data) return

  let payload
  try {
    payload = event.data.json()
  } catch {
    payload = { title: 'AirQ Monitor', body: event.data.text() }
  }

  const options = {
    body:    payload.body  ?? '',
    icon:    payload.icon  ?? '/icon-192.png',
    badge:   payload.badge ?? '/icon-badge.png',
    data:    payload.data  ?? {},
    vibrate: [200, 100, 200],
  }

  event.waitUntil(
    self.registration.showNotification(payload.title ?? 'AirQ Monitor', options)
  )
})

self.addEventListener('notificationclick', function (event) {
  event.notification.close()

  const url = event.notification.data?.url ?? '/'

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (const client of clientList) {
        if (client.url.includes(url) && 'focus' in client) {
          return client.focus()
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(url)
      }
    })
  )
})
