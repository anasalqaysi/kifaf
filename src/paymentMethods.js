import { formatAmount } from './pricing.js'

export const DEFAULT_PAYMENT_SETTINGS = {
  checkoutMode: 'direct', // 'direct' | 'gateway'
  gatewayProvider: 'none', // 'none' | 'moyasar' | 'tap' | 'hyperpay' | 'custom'
  gatewayPublicKey: '',
  bankName: '',
  accountHolder: '',
  iban: '',
  stcPayPhone: '',
  defaultPaymentLink: '',
}

const normalizeCardDigits = (value = '') => String(value)
  .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
  .replace(/\D/g, '')

export function validateCardInput(cardDetails = {}) {
  const num = normalizeCardDigits(cardDetails.number)
  if (num.length < 13 || num.length > 19) {
    return { valid: false, error: 'أدخل رقم بطاقة بنكية صحيحًا (من 13 إلى 19 رقمًا).' }
  }
  let sum = 0
  let shouldDouble = false
  for (let i = num.length - 1; i >= 0; i--) {
    let digit = Number(num[i])
    if (shouldDouble) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    shouldDouble = !shouldDouble
  }
  if (sum % 10 !== 0) {
    return { valid: false, error: 'رقم البطاقة البنكية غير صالح، يرجى التحقق منه.' }
  }
  const holderName = String(cardDetails.name || '').trim()
  if (holderName.length < 2) {
    return { valid: false, error: 'أدخل اسم حامل البطاقة كما يظهر على البطاقة.' }
  }
  const expMatch = String(cardDetails.expiry || '').trim().match(/^(0[1-9]|1[0-2])\/(\d{2})$/)
  if (!expMatch) {
    return { valid: false, error: 'أدخل تاريخ انتهاء البطاقة بصيغة شهر/سنة (MM/YY).' }
  }
  const expMonth = Number(expMatch[1])
  const expYear = 2000 + Number(expMatch[2])
  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() + 1
  if (expYear < currentYear || (expYear === currentYear && expMonth < currentMonth)) {
    return { valid: false, error: 'تاريخ صلاحية البطاقة منتهٍ.' }
  }
  const cvv = normalizeCardDigits(cardDetails.cvv)
  if (cvv.length < 3 || cvv.length > 4) {
    return { valid: false, error: 'أدخل رمز الأمان (CVV) المكوّن من 3 أو 4 أرقام.' }
  }
  return {
    valid: true,
    maskedLast4: num.slice(-4),
    expiry: `${expMatch[1]}/${expMatch[2]}`,
    holderName,
  }
}

/**
 * نقطة الربط الموحدة لبوابة الدفع الإلكتروني (Moyasar / Tap / HyperPay).
 * لا تخزن بيانات البطاقة الخام أبداً، وتشترط وجود مزود دفع مربوط لتأكيد الدفع الإلكتروني.
 */
export async function authorizeGatewayPayment({
  method,
  total,
  phone,
  customerName,
  cardDetails,
  adapter = typeof window !== 'undefined' ? window.KifafPaymentGateway : null,
}) {
  if (method === 'cash') {
    return { authorized: true, status: 'cash_on_delivery', transactionId: null }
  }
  let sanitizedCardMeta = null
  if (method === 'card') {
    const check = validateCardInput(cardDetails)
    if (!check.valid) {
      throw new Error(check.error)
    }
    sanitizedCardMeta = {
      maskedLast4: check.maskedLast4,
      expiry: check.expiry,
      holderName: check.holderName,
    }
  }
  if (!adapter || typeof adapter.authorize !== 'function') {
    throw new Error('بوابة الدفع الإلكتروني قيد الربط حالياً، يرجى اختيار الدفع عند الاستلام أو التحويل المباشر.')
  }
  const result = await adapter.authorize({
    method,
    amount: Math.max(0, Number(total) || 0),
    currency: 'SAR',
    phone,
    customerName,
    cardMeta: sanitizedCardMeta,
  })
  if (!result || !result.authorized || !result.transactionId) {
    throw new Error(result?.error || 'لم يتم اعتماد عملية الدفع من المزود، يرجى المحاولة مجدداً.')
  }
  return {
    authorized: true,
    status: 'paid',
    transactionId: String(result.transactionId),
  }
}

export const MANUAL_PAYMENT_METHODS = ['whatsapp_pay', 'whatsapp_bank', 'whatsapp_link']

export function isManualCoordinationPayment(method) {
  return MANUAL_PAYMENT_METHODS.includes(method)
}

export function getPaymentMethodLabel(method, orderType = 'pickup') {
  switch (method) {
    case 'apple_pay':
      return 'Apple Pay'
    case 'card':
      return 'بطاقة مدى / ائتمان'
    case 'cash':
      return orderType === 'delivery' ? 'الدفع عند الاستلام' : 'الدفع في الفرع'
    case 'whatsapp_bank':
      return 'تحويل بنكي (عبر واتساب)'
    case 'whatsapp_link':
      return 'رابط دفع مباشر (عبر واتساب)'
    case 'whatsapp_pay':
      return 'تحويل بنكي / رابط دفع'
    default:
      return 'غير محدد'
  }
}

export function normalizeWhatsappNumber(phone, fallback = '') {
  const digits = String(phone || fallback || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('05') && digits.length === 10) {
    return `966${digits.slice(1)}`
  }
  if (digits.startsWith('5') && digits.length === 9) {
    return `966${digits}`
  }
  if (digits.startsWith('00')) {
    return digits.slice(2)
  }
  return digits
}

function buildOrderItemsSummary(order) {
  if (!Array.isArray(order?.items) || order.items.length === 0) return null
  return order.items.map((item) => `${item.name} × ${item.qty}`).join('، ')
}

function getOrderTrackingUrl(order, originOverride) {
  const origin = originOverride
    || (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://kifaf.vercel.app')
  return order?.id ? `${origin}/order/${order.id}` : origin
}

/**
 * رابط واتساب يرسله الكاشير / المدير للعميل لتزويده ببيانات الحساب البنكي أو رابط الدفع المباشر
 */
export function buildAdminPaymentWhatsAppUrl({
  order,
  paymentSettings = DEFAULT_PAYMENT_SETTINGS,
  mode = 'bank', // 'bank' | 'link'
  customPaymentLink = '',
  origin,
}) {
  if (!order?.phone) return '#'
  const cleanPhone = normalizeWhatsappNumber(order.phone)
  if (!cleanPhone) return '#'

  const totalText = `${formatAmount(order.total || 0)} ريال`
  const itemsSummary = buildOrderItemsSummary(order)
  const orderUrl = getOrderTrackingUrl(order, origin)
  const settings = { ...DEFAULT_PAYMENT_SETTINGS, ...(paymentSettings || {}) }

  const lines = [
    `أهلاً بك عميلنا العزيز ${order.name || ''} في مقهى كفاف`,
    '',
    `شكراً لطلبك رقم *#${order.no}*`,
    itemsSummary ? `*الأصناف:* ${itemsSummary}` : null,
    `*إجمالي المبلغ المستحق:* ${totalText}`,
    '',
  ]

  if (mode === 'link') {
    const paymentLink = String(customPaymentLink || settings.defaultPaymentLink || '').trim()
    lines.push('*رابط الدفع الإلكتروني المباشر لإتمام طلبك:*')
    if (paymentLink) {
      lines.push(paymentLink)
    } else {
      lines.push('[أرفق رابط الدفع هنا]')
    }
    lines.push('')
    lines.push('بمجرد إتمام الدفع سيبدأ الباريستا بتحضير طلبك فوراً بكل عناية.')
  } else {
    lines.push('*بيانات الحساب البنكي لإتمام التحويل:*')
    if (settings.bankName) lines.push(`• البنك: ${settings.bankName}`)
    if (settings.accountHolder) lines.push(`• اسم الحساب: ${settings.accountHolder}`)
    if (settings.iban) lines.push(`• الآيبان (IBAN): ${settings.iban}`)
    if (settings.stcPayPhone) lines.push(`• التحويل السريع / STC Pay: ${settings.stcPayPhone}`)
    if (!settings.bankName && !settings.accountHolder && !settings.iban && !settings.stcPayPhone) {
      lines.push('• رقم الآيبان / الحساب: [أضف بيانات الحساب هنا]')
    }
    lines.push('')
    lines.push('فضلاً إرسال صورة إيصال التحويل في هذه المحادثة ليبدأ الباريستا تحضير طلبك فوراً.')
  }

  lines.push('')
  lines.push('*رابط متابعة حالة طلبك مباشرة:*')
  lines.push(orderUrl)

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.filter((line) => line !== null).join('\n'))}`
}

/**
 * رابط واتساب يستخدمه العميل بعد اعتماد الطلب لمراسلة المقهى واستلام الحساب البنكي أو رابط الدفع
 */
export function buildCustomerPaymentWhatsAppUrl({
  order,
  cafeWhatsapp = '966500000000',
}) {
  const cleanCafePhone = normalizeWhatsappNumber(cafeWhatsapp, '966500000000')
  if (!order) return `https://wa.me/${cleanCafePhone}`

  const totalText = `${formatAmount(order.total || 0)} ريال`
  const itemsSummary = buildOrderItemsSummary(order)

  let preferenceLine = 'أرغب في تزويدي ببيانات الحساب البنكي أو رابط الدفع لإتمام الطلب.'
  if (order.paymentMethod === 'whatsapp_bank') {
    preferenceLine = 'أرغب في تزويدي ببيانات الحساب البنكي (الآيبان) لتحويل مبلغ الطلب.'
  } else if (order.paymentMethod === 'whatsapp_link') {
    preferenceLine = 'أرغب في تزويدي برابط دفع إلكتروني مباشر لسداد مبلغ الطلب.'
  }

  const lines = [
    'مرحباً مقهى كفاف،',
    `اعتمدت طلبي الآن رقم *#${order.no}* باسم (${order.name || 'عميل كفاف'})`,
    itemsSummary ? `*الأصناف:* ${itemsSummary}` : null,
    `*الإجمالي:* ${totalText}`,
    '',
    preferenceLine,
  ].filter(Boolean)

  return `https://wa.me/${cleanCafePhone}?text=${encodeURIComponent(lines.join('\n'))}`
}

