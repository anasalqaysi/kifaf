/* eslint-disable no-restricted-globals */
// Kifaf Coffee - Web Push & Background Notifications Service Worker
const SW_VERSION = 'kifaf-sw-v2'

self.addEventListener('install', (event) => {
  // تفعيل ملف الخدمة فوراً دون انتظار إغلاق الصفحات السابقة
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  // السيطرة على كافة التبويبات المفتوحة فوراً
  event.waitUntil(self.clients.claim())
})

// استقبال إشعارات الدفع في الخلفية (Web Push Event) حتى لو كان الموقع مغلقاً
self.addEventListener('push', (event) => {
  let data = {
    title: 'كفاف | تحديث جديد للطلب ☕',
    body: 'هناك تحديث جديد بخصوص طلبك في كفاف.',
    icon: '/icon-192.png',
    badge: '/badge-96.png',
    tag: 'kifaf-order-update',
    url: '/',
  }

  if (event.data) {
    try {
      const payload = event.data.json()
      data = { ...data, ...payload }
    } catch {
      data.body = event.data.text() || data.body
    }
  }

  const options = {
    body: data.body,
    icon: data.icon || '/icon-192.png',
    badge: data.badge || '/badge-96.png',
    tag: data.tag || 'kifaf-notif',
    dir: 'rtl',
    lang: 'ar',
    vibrate: [150, 80, 150],
    renotify: true,
    data: {
      url: data.url || '/',
      dateOfArrival: Date.now(),
    },
    actions: [
      { action: 'open_order', title: '👀 تتبع الطلب' },
      { action: 'close', title: 'إغلاق' },
    ],
  }

  event.waitUntil(self.registration.showNotification(data.title, options))
})

// عند نقر العميل على الإشعار من شريط التنبيهات أو شاشة القفل
self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  if (event.action === 'close') {
    return
  }

  const targetUrl = event.notification.data?.url || '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // إذا كان هناك تبويب مفتوح بالفعل، ننتقل إليه ونركز عليه
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          if (targetUrl && targetUrl !== '/') {
            client.navigate(targetUrl)
          }
          return client.focus()
        }
      }
      // إذا لم يكن هناك تبويب مفتوح، نفتح نافذة جديدة للموقع
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
    })
  )
})
