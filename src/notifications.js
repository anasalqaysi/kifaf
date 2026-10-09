import { playCustomerChime, unlockAudio } from './audio.js'

export const ONESIGNAL_APP_ID =
  import.meta.env.VITE_ONESIGNAL_APP_ID || 'afc827fa-3847-411b-9104-e6aef7dea0c9'
export const ONESIGNAL_REST_KEY =
  import.meta.env.VITE_ONESIGNAL_REST_API_KEY ||
  'REDACTED_ONESIGNAL_KEY'

const NOTIF_PREFS_KEY = 'kifaf.customer_notif_prefs'
const PUSH_SUBSCRIPTION_KEY = 'kifaf.push_subscription'

let swRegistrationPromise = null
let oneSignalInitPromise = null

/**
 * تهيئة OneSignal Web SDK v16
 */
export function initOneSignal() {
  if (typeof window === 'undefined') return Promise.resolve(null)
  if (oneSignalInitPromise) return oneSignalInitPromise

  oneSignalInitPromise = new Promise((resolve) => {
    window.OneSignalDeferred = window.OneSignalDeferred || []
    window.OneSignalDeferred.push((OneSignal) => {
      resolve(OneSignal)
    })
  })

  return oneSignalInitPromise
}

/**
 * تسجيل ملف الخدمة (Service Worker) لدعم إشعارات الخلفية
 */
export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null)
  }
  if (!swRegistrationPromise) {
    // نهيئ OneSignal بالتزامن مع الخدمة
    initOneSignal().catch(() => {})

    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        reg.update().catch(() => {})
        return reg
      })
      .catch((err) => {
        console.warn('Service Worker registration fallback to OneSignal:', err)
        return null
      })
  }
  return swRegistrationPromise
}

/**
 * جلب إعدادات الإشعارات الحالية للعميل من التخزين المحلي
 */
export function getCustomerNotifSettings() {
  try {
    const raw = localStorage.getItem(NOTIF_PREFS_KEY)
    if (raw) return JSON.parse(raw)
  } catch {}
  return { enabled: true, sound: true }
}

/**
 * حفظ تفضيلات إشعارات العميل (تفعيل أو إلغاء)
 */
export function saveCustomerNotifSettings(settings) {
  try {
    localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(settings))
  } catch {}
}

/**
 * التحقق من دعم المتصفح لنظام الإشعارات
 */
export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window
}

/**
 * التحقق من دعم المتصفح لـ Service Worker
 */
export function isServiceWorkerSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator
}

/**
 * التحقق من دعم إشعارات الويب عبر PushManager
 */
export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  )
}

/**
 * حالة إذن الإشعارات في المتصفح ('granted' | 'denied' | 'default' | 'unsupported')
 */
export function getNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported'
  return Notification.permission
}

/**
 * طلب إذن إرسال الإشعارات من العميل وربطه بـ OneSignal
 */
export async function requestCustomerNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported'
  try {
    unlockAudio()
    registerServiceWorker()

    // طلب الإذن النظيف المباشر عبر المتصفح (عربي بالكامل ومدمج في نظام التشغيل بدون أي إعلانات)
    const permission = await Notification.requestPermission()

    // إذا وافق العميل، نسجل جهازه في OneSignal في الخلفية بدون أي نوافذ منبثقة
    if (permission === 'granted') {
      try {
        const os = await initOneSignal()
        if (os?.User?.pushSubscription?.optIn) {
          await os.User.pushSubscription.optIn()
        }
      } catch {}
    }

    return permission
  } catch (err) {
    console.warn('Notification permission error:', err)
    return 'denied'
  }
}

/**
 * جلب معرف الاشتراك الحالي في OneSignal لتخزينه مع الطلب
 */
export async function getOneSignalSubscriptionId() {
  const os = await initOneSignal()
  if (!os) return null
  try {
    return os.User?.pushSubscription?.id || null
  } catch {
    return null
  }
}

/**
 * تعيين هوية العميل في OneSignal (رقم الهاتف أو المعرف)
 */
export async function setOneSignalCustomer(identifier) {
  if (!identifier) return
  const os = await initOneSignal()
  if (!os) return
  try {
    if (os.login) {
      await os.login(String(identifier))
    }
  } catch (err) {
    console.warn('OneSignal login error:', err)
  }
}

/**
 * إضافة وسم رقم الطلب لجهاز العميل
 */
export async function setOneSignalOrderTag(orderId, orderNo) {
  const os = await initOneSignal()
  if (!os) return
  try {
    if (orderId && os.User?.addTag) {
      await os.User.addTag('active_order_id', String(orderId))
    }
    if (orderNo && os.User?.addTag) {
      await os.User.addTag('active_order_no', String(orderNo))
    }
  } catch (err) {
    console.warn('OneSignal addTag error:', err)
  }
}

/**
 * إرسال إشعار Web Push عبر OneSignal REST API حتى لو كان الموقع مغلقاً بالكامل
 */
export async function sendOneSignalPush({
  title,
  body,
  url = '/',
  subscriptionId = null,
  externalId = null,
  orderId = null,
  broadcast = false,
}) {
  if (!ONESIGNAL_APP_ID || !ONESIGNAL_REST_KEY) {
    console.warn('OneSignal credentials missing for REST API push')
    return { success: false, reason: 'missing_keys' }
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const fullUrl = url.startsWith('http') ? url : origin ? `${origin}${url}` : url
  const logoIconUrl = origin ? `${origin}/icon-256.png` : 'https://kifaf.vercel.app/icon-256.png'
  const badgeIconUrl = origin ? `${origin}/badge-96.png` : 'https://kifaf.vercel.app/badge-96.png'
  const coffeeImageUrl = origin ? `${origin}/img/v60.jpg` : 'https://kifaf.vercel.app/img/v60.jpg'

  const payload = {
    app_id: ONESIGNAL_APP_ID,
    headings: { en: title, ar: title },
    contents: { en: body, ar: body },
    url: fullUrl,
    priority: 10,
    chrome_web_icon: logoIconUrl,
    firefox_icon: logoIconUrl,
    chrome_web_badge: badgeIconUrl,
    chrome_web_image: coffeeImageUrl,
  }

  if (broadcast) {
    payload.included_segments = ['Total Subscriptions']
  } else if (subscriptionId) {
    payload.include_subscription_ids = [subscriptionId]
  } else if (externalId) {
    payload.include_aliases = { external_id: [String(externalId)] }
    payload.target_channel = 'push'
  } else if (orderId) {
    payload.filters = [{ field: 'tag', key: 'active_order_id', relation: '=', value: String(orderId) }]
  } else {
    // إرسال عام لجميع المشتركين
    payload.included_segments = ['Total Subscriptions']
  }

  try {
    const res = await fetch('https://onesignal.com/api/v1/notifications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Key ${ONESIGNAL_REST_KEY}`,
      },
      body: JSON.stringify(payload),
    })
    const data = await res.json()
    return { success: res.ok, data }
  } catch (err) {
    console.warn('OneSignal push send failed:', err)
    return { success: false, error: err.message }
  }
}

/**
 * نصوص الإشعارات المناسبة لكل مرحلة من مراحل الطلب
 */
export function getOrderStatusNotification(order, status) {
  const no = order?.no || ''
  const orderUrl = order?.id ? `/order/${order.id}` : '/'

  switch (status) {
    case 'قيد التحضير':
      return {
        title: 'كفاف | بدأ تحضير طلبك ☕',
        body: `طلبك #${no} يقوم الباريستا بتحضيره الآن بأعلى عناية.`,
        tag: `order-${order.id}-prep`,
        url: orderUrl,
      }
    case 'جاهز للاستلام':
      return {
        title: 'كفاف | قهوتك جاهزة للاستلام! 🎉',
        body: `طلبك #${no} جاهز ولذيذ، تفضل باستلامه من الفرع.`,
        tag: `order-${order.id}-ready`,
        url: orderUrl,
      }
    case 'خرج للتوصيل':
      return {
        title: 'كفاف | طلبك خرج للتوصيل! 🛵',
        body: `طلبك #${no} في طريقه إليك الآن مع كابتن التوصيل.`,
        tag: `order-${order.id}-delivery`,
        url: orderUrl,
      }
    case 'مكتمل':
      return {
        title: 'كفاف | بالعافية عليك! ✨',
        body: `تم تسليم طلبك #${no} بنجاح. شكراً لاختيارك كفاف!`,
        tag: `order-${order.id}-done`,
        url: orderUrl,
      }
    case 'ملغي':
      return {
        title: 'كفاف | تم إلغاء الطلب ⚠️',
        body: `تم إلغاء طلبك #${no}. تواصل معنا عبر واتساب لأي مساعدة.`,
        tag: `order-${order.id}-cancelled`,
        url: orderUrl,
      }
    default:
      return null
  }
}

/**
 * إرسال إشعار للعميل (محلي + Push عبر OneSignal إذا لزم الأمر)
 */
export async function sendCustomerNotification({
  title,
  body,
  tag = 'kifaf-notif',
  url = '/',
  icon = '/icon-192.png',
  badge = '/badge-96.png',
  push = false,
  order = null,
}) {
  const prefs = getCustomerNotifSettings()
  if (!prefs.enabled) return { delivered: false, reason: 'disabled_by_user' }

  // تشغيل نغمة لطيفة إذا كان الصوت مفعلاً
  if (prefs.sound) {
    unlockAudio()
    playCustomerChime()
  }

  // إرسال حدث مرئي فوري داخل الموقع لعرض إشعار كفاف العلوي الفخم على الشاشة
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('kifaf:notification', {
        detail: { title, body, url, tag, icon },
      })
    )
  }

  // إذا طُلب إرسال Push Notification (أو إذا كان هناك طلب نشط)
  if (push) {
    sendOneSignalPush({
      title,
      body,
      url,
      subscriptionId: order?.oneSignalSubscriptionId,
      externalId: order?.phone || order?.customerId,
      orderId: order?.id,
    }).catch(() => {})
  }

  // إرسال إشعار المتصفح/النظام في التبويب المفتوح
  if (isNotificationSupported() && Notification.permission === 'granted') {
    if (isServiceWorkerSupported()) {
      try {
        const reg = await navigator.serviceWorker.ready
        if (reg && 'showNotification' in reg) {
          const uniqueTag = tag && tag !== 'kifaf-notif' ? tag : `kifaf-${Date.now()}`
          await reg.showNotification(title, {
            body,
            icon: icon || '/icon-192.png',
            badge: badge || '/badge-96.png',
            tag: uniqueTag,
            dir: 'rtl',
            lang: 'ar',
            data: { url },
          })
          return { delivered: true, native: true, method: 'service_worker' }
        }
      } catch (swErr) {
        console.warn('Service Worker notification fallback:', swErr)
      }
    }

    try {
      const notif = new Notification(title, {
        body,
        icon,
        badge: icon,
        tag,
        dir: 'rtl',
        lang: 'ar',
      })
      notif.onclick = () => {
        window.focus()
        if (url && url !== '/') {
          window.location.href = url
        }
        notif.close()
      }
      return { delivered: true, native: true, method: 'window_notification' }
    } catch (err) {
      console.warn('Native notification failed:', err)
    }
  }

  return { delivered: true, native: false }
}

/**
 * إرسال Web Push عند تغيير حالة الطلب من الباريستا
 */
export async function sendOrderStatusPush(order, newStatus) {
  if (!order) return
  const notif = getOrderStatusNotification(order, newStatus)
  if (!notif) return

  return sendOneSignalPush({
    title: notif.title,
    body: notif.body,
    url: notif.url,
    subscriptionId: order.oneSignalSubscriptionId,
    externalId: order.phone || order.customerId,
    orderId: order.id,
  })
}
