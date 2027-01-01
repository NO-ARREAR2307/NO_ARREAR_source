// NO_ARREAR service worker: Web Push only. It has no fetch handler, so it never caches or changes requests.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

const openWindows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true })

self.addEventListener('push', (event) => {
  let data
  try {
    data = event.data?.json() ?? {}
  } catch {
    data = { body: event.data?.text() }
  }
  // Every push must show a notification (browsers revoke subscriptions that stay silent).
  event.waitUntil(Promise.all([
    self.registration.showNotification(data.title || 'NO_ARREAR', {
      body: data.body || 'You have a new study notification.',
      tag: data.tag,
      icon: '/icon-192.png',
      badge: '/favicon.png',
      data: { url: data.url || '/dashboard#notifications' },
    }),
    // Open pages refresh their dashboard list.
    openWindows().then((list) => list.forEach((client) => client.postMessage({ type: 'noarrear:push' }))),
  ]))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/dashboard', self.location.origin)
  if (target.origin !== self.location.origin) return
  const url = `${target.pathname}${target.search}${target.hash}`

  event.waitUntil(openWindows().then(async (list) => {
    const client = list.find((c) => c.focused) ?? list[0]
    if (!client) return self.clients.openWindow(url)
    client.postMessage({ type: 'noarrear:open', url })
    return client.focus()
  }))
})
