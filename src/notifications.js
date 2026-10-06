import { playCustomerChime, unlockAudio } from './audio.js'

const NOTIF_PREFS_KEY = 'kifaf.customer_notif_prefs'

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
 * حالة إذن الإشعارات في المتصفح ('granted' | 'denied' | 'default' | 'unsupported')
 */
export function getNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported'
  return Notification.permission
}

/**
 * طلب إذن إرسال الإشعارات من العميل في المتصفح
 */
export async function requestCustomerNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported'
  try {
    unlockAudio()
    const perm = await Notification.requestPermission()
    return perm
  } catch (err) {
    console.warn('Notification permission error:', err)
    return 'denied'
  }
}

/**
 * نصوص الإشعارات المناسبة لكل مرحلة من مراحل الطلب
 */
export function getOrderStatusNotification(order, status) {
  const no = order?.no || ''
  switch (status) {
    case 'قيد التحضير':
      return {
        title: 'كفاف | بدأ تحضير طلبك ☕',
        body: `طلبك #${no} يقوم الباريستا بتحضيره الآن بأعلى عناية.`,
        tag: `order-${order.id}-prep`,
      }
    case 'جاهز للاستلام':
      return {
        title: 'كفاف | قهوتك جاهزة للاستلام! 🎉',
        body: `طلبك #${no} جاهز ولذيذ، تفضل باستلامه من الفرع.`,
        tag: `order-${order.id}-ready`,
      }
    case 'خرج للتوصيل':
      return {
        title: 'كفاف | طلبك خرج للتوصيل! 🛵',
        body: `طلبك #${no} في طريقه إليك الآن مع كابتن التوصيل.`,
        tag: `order-${order.id}-delivery`,
      }
    case 'مكتمل':
      return {
        title: 'كفاف | بالعافية عليك! ✨',
        body: `تم تسليم طلبك #${no} بنجاح. شكراً لاختيارك كفاف!`,
        tag: `order-${order.id}-done`,
      }
    case 'ملغي':
      return {
        title: 'كفاف | تم إلغاء الطلب ⚠️',
        body: `تم إلغاء طلبك #${no}. تواصل معنا عبر واتساب لأي مساعدة.`,
        tag: `order-${order.id}-cancelled`,
      }
    default:
      return null
  }
}

/**
 * إرسال إشعار للعميل (نظام + صوت) مع احترام خيارات الإلغاء
 */
export function sendCustomerNotification({ title, body, tag = 'kifaf-notif' }) {
  const prefs = getCustomerNotifSettings()
  // إذا ألغى العميل الإشعارات، نتوقف فوراً
  if (!prefs.enabled) return { delivered: false, reason: 'disabled_by_user' }

  // تشغيل نغمة لطيفة إذا كان الصوت مفعلاً
  if (prefs.sound) {
    unlockAudio()
    playCustomerChime()
  }

  // إرسال إشعار المتصفح/النظام إذا كان مسموحاً
  if (isNotificationSupported() && Notification.permission === 'granted') {
    try {
      const notif = new Notification(title, {
        body,
        icon: '/img/matcha.jpg',
        badge: '/img/matcha.jpg',
        tag,
        dir: 'rtl',
        lang: 'ar',
      })
      notif.onclick = () => {
        window.focus()
        notif.close()
      }
      return { delivered: true, native: true }
    } catch (err) {
      console.warn('Native notification failed:', err)
    }
  }

  return { delivered: true, native: false }
}
