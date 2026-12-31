/**
 * أدوات الطلب المسبق (Pre-order lead time) وحساب/تنسيق موعد الاستلام أو التوصيل
 */

const GRACE_MS = 5 * 60 * 1000 // سماحية 5 دقائق لتفادي رفض الطلب بسبب بطء الشبكة
const SLOT_STEP_MS = 15 * 60 * 1000

export function normalizeLeadTimeHours(value) {
  const num = Number(value)
  if (!Number.isFinite(num) || num <= 0) return 0
  return Math.max(0, Math.round(num))
}

export function getOrderMaxLeadHours(cartLines = []) {
  return cartLines.reduce((max, line) => {
    const hrs = normalizeLeadTimeHours(line?.p?.leadTimeHours ?? line?.leadTimeHours)
    return hrs > max ? hrs : max
  }, 0)
}

export function hasMixedPreorderAndInstant(cartLines = []) {
  if (!Array.isArray(cartLines) || cartLines.length < 2) return false
  let hasPreorder = false
  let hasInstant = false
  for (const line of cartLines) {
    const hrs = normalizeLeadTimeHours(line?.p?.leadTimeHours ?? line?.leadTimeHours)
    if (hrs > 0) hasPreorder = true
    else hasInstant = true
    if (hasPreorder && hasInstant) return true
  }
  return false
}

export function getMinPreorderDate(leadHours, nowMs = Date.now()) {
  const hrs = normalizeLeadTimeHours(leadHours)
  if (hrs <= 0) return new Date(nowMs)
  const targetMs = nowMs + hrs * 60 * 60 * 1000
  const roundedMs = Math.ceil(targetMs / SLOT_STEP_MS) * SLOT_STEP_MS
  return new Date(roundedMs)
}

export function toDatetimeLocalValue(date) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatLeadTimeLabel(hours) {
  const h = normalizeLeadTimeHours(hours)
  if (h <= 0) return ''
  if (h === 1) return 'قبل ساعة'
  if (h === 2) return 'قبل ساعتين'
  if (h <= 10) return `قبل ${h} ساعات`
  return `قبل ${h} ساعة`
}

export function formatLeadTimeBadge(hours) {
  const label = formatLeadTimeLabel(hours)
  return label ? `طلب مسبق · ${label}` : ''
}

export function formatPreorderTime(value) {
  if (!value) return ''
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('ar-SA-u-nu-latn', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function validatePreorderTime(value, leadHours, nowMs = Date.now()) {
  const hrs = normalizeLeadTimeHours(leadHours)
  if (hrs <= 0) return { valid: true, iso: null }

  if (!value) {
    return { valid: false, error: `يرجى تحديد موعد الاستلام أو التوصيل (${formatLeadTimeLabel(hrs)} على الأقل).` }
  }

  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, error: 'صيغة الموعد غير صحيحة، يرجى اختيار موعد صالح.' }
  }

  const minAllowedMs = nowMs + hrs * 60 * 60 * 1000 - GRACE_MS
  if (parsed.getTime() < minAllowedMs) {
    return {
      valid: false,
      error: `هذا الطلب يحتوي على صنف طلب مسبق، يجب أن يكون الموعد ${formatLeadTimeLabel(hrs)} على الأقل من الآن.`,
    }
  }

  return { valid: true, iso: parsed.toISOString() }
}

const HALF_HOUR_MS = 30 * 60 * 1000

function localDayKey(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * قائمة أيام الطلب المسبق المتاحة (7 أيام تبدأ من أول يوم فيه وقت متاح بعد مدة التحضير)
 */
export function buildPreorderDayOptions(leadHours, nowMs = Date.now(), daysCount = 7) {
  const minMs = Math.ceil((nowMs + normalizeLeadTimeHours(leadHours) * 60 * 60 * 1000) / HALF_HOUR_MS) * HALF_HOUR_MS
  const nowDate = new Date(nowMs)
  const todayKey = localDayKey(nowDate)
  const tomorrow = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + 1)
  const tomorrowKey = localDayKey(tomorrow)

  const options = []
  const minDate = new Date(minMs)
  const startDay = new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate())

  for (let offset = 0; offset < daysCount + 3 && options.length < daysCount; offset++) {
    const dayDate = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + offset)
    const key = localDayKey(dayDate)
    const slots = buildPreorderTimeSlots(key, leadHours, nowMs)
    if (slots.length === 0) continue

    let shortLabel = dayDate.toLocaleDateString('ar-SA-u-nu-latn', { weekday: 'short' })
    if (key === todayKey) shortLabel = 'اليوم'
    else if (key === tomorrowKey) shortLabel = 'غداً'

    const dateLabel = dayDate.toLocaleDateString('ar-SA-u-nu-latn', { day: 'numeric', month: 'short' })
    options.push({ key, label: shortLabel, dateLabel })
  }

  // تأكد من وجود يوم بديل على الأقل يحتوي على أوقات متاحة إذا كان الوقت متأخراً جداً
  if (options.length === 0) {
    let fallback = new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate())
    if (buildPreorderTimeSlots(localDayKey(fallback), leadHours, nowMs).length === 0) {
      fallback = new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate() + 1)
    }
    const key = localDayKey(fallback)
    options.push({
      key,
      label: key === todayKey ? 'اليوم' : key === tomorrowKey ? 'غداً' : fallback.toLocaleDateString('ar-SA-u-nu-latn', { weekday: 'short' }),
      dateLabel: fallback.toLocaleDateString('ar-SA-u-nu-latn', { day: 'numeric', month: 'short' }),
    })
  }

  return options
}

/**
 * أوقات الاستلام/التوصيل المتاحة ليوم محدد (بفواصل 30 دقيقة وأرقام إنجليزية 0-9)
 */
export function buildPreorderTimeSlots(dayKey, leadHours, nowMs = Date.now()) {
  if (!dayKey) return []
  const parts = String(dayKey).split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return []
  const [y, m, d] = parts

  const hrs = normalizeLeadTimeHours(leadHours)
  const minMs = Math.ceil((nowMs + hrs * 60 * 60 * 1000) / HALF_HOUR_MS) * HALF_HOUR_MS
  const slots = []

  // فترات كل 30 دقيقة خلال اليوم (7:00 ص حتى 11:30 م)
  for (let hour = 7; hour <= 23; hour++) {
    for (const minute of [0, 30]) {
      const slotDate = new Date(y, m - 1, d, hour, minute, 0, 0)
      if (slotDate.getTime() < minMs) continue
      const label = slotDate.toLocaleTimeString('ar-SA-u-nu-latn', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })
      slots.push({
        iso: slotDate.toISOString(),
        value: toDatetimeLocalValue(slotDate),
        label,
      })
    }
  }

  return slots
}
