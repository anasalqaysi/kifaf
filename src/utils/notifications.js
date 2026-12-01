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
        title: 'كفاف | بدأ تحضير طلبك',
        body: `طلبك #${no} يقوم الباريستا بتحضيره الآن بأعلى عناية.`,
        tag: `order-${order.id}-prep`,
        url: orderUrl,
      }
    case 'جاهز للاستلام':
      return {
        title: 'كفاف | قهوتك جاهزة للاستلام!',
        body: `طلبك #${no} جاهز ولذيذ، تفضل باستلامه من الفرع.`,
        tag: `order-${order.id}-ready`,
        url: orderUrl,
      }
    case 'خرج للتوصيل':
      return {
        title: 'كفاف | طلبك خرج للتوصيل!',
        body: `طلبك #${no} في طريقه إليك الآن مع كابتن التوصيل.`,
        tag: `order-${order.id}-delivery`,
        url: orderUrl,
      }
    case 'مكتمل':
      return {
        title: 'كفاف | بالعافية عليك!',
        body: `تم تسليم طلبك #${no} بنجاح. شكراً لاختيارك كفاف!`,
        tag: `order-${order.id}-done`,
        url: orderUrl,
      }
    case 'ملغي':
      return {
        title: 'كفاف | تم إلغاء الطلب',
        body: `تم إلغاء طلبك #${no}. تواصل معنا عبر واتساب لأي مساعدة.`,
        tag: `order-${order.id}-cancelled`,
        url: orderUrl,
      }
    default:
      return null
  }
}

/**
 * يسمح فقط بروابط داخلية تبدأ بـ "/" (ويمنع "//" والروابط الخارجية مثل javascript: أو https://)
 */
export function safeInternalUrl(url) {
  const value = String(url || '')
  return /^\/(?!\/)[^\s\\]*$/.test(value) ? value : '/'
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
        detail: { title: String(title || ''), body: String(body || ''), url: safeInternalUrl(url), tag, icon: safeInternalUrl(icon) },
      })
    )
  }

  return { delivered: true, inApp: true }
}
