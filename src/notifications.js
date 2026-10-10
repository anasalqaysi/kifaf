import { playCustomerChime, unlockAudio } from './audio.js'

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
 * إرسال إشعار داخلي للعميل (يظهر فقط في شريط التنبيهات المنزلق أعلى الشاشة + نغمة لطيفة)
 */
export async function sendCustomerNotification({
  title,
  body,
  tag = 'kifaf-notif',
  url = '/',
  icon = '/icon-192.png',
}) {
  try {
    unlockAudio()
    playCustomerChime()
  } catch {}

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('kifaf:notification', {
        detail: { title, body, url, tag, icon },
      })
    )
  }

  return { delivered: true, inApp: true }
}

// دالات خاملة لضمان عدم حدوث أي أخطاء بدون أي اتصال خارجي
export function initOneSignal() { return Promise.resolve(null) }
export function registerServiceWorker() { return Promise.resolve(null) }
export function getCustomerNotifSettings() { return { enabled: true, sound: true } }
export function saveCustomerNotifSettings() {}
export function isNotificationSupported() { return false }
export function isServiceWorkerSupported() { return false }
export function isPushSupported() { return false }
export function getNotificationPermission() { return 'default' }
export async function requestCustomerNotificationPermission() { return 'granted' }
export async function getOneSignalSubscriptionId() { return null }
export async function setOneSignalCustomer() {}
export async function setOneSignalOrderTag() {}
export async function sendOneSignalPush() { return { success: true } }
export async function sendOrderStatusPush() { return { success: true } }
