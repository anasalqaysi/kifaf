import { generateSecureId } from '../utils/cryptoUtils.js'

export const uid = () => generateSecureId(12)

export const computeSessionProof = (customer) => {
  if (!customer?.id) return ''
  if (customer.pass) {
    const passStr = String(customer.pass)
    if (passStr.startsWith('pbkdf2:')) {
      const parts = passStr.split(':')
      if (parts.length !== 3 || parts[2].length < 16) return ''
      return `${customer.id}:${parts[2].slice(0, 32)}`
    }
    if (passStr.startsWith('sha256:')) {
      return `${customer.id}:${passStr.slice(7, 39)}`
    }
  }
  if (customer.userId) {
    return `${customer.id}:auth:${customer.userId}`
  }
  return ''
}

export const maskEmail = (email) => {
  const clean = String(email || '').trim().toLowerCase()
  const atIndex = clean.indexOf('@')
  if (atIndex <= 0 || atIndex === clean.length - 1) return '***'
  const local = clean.slice(0, atIndex)
  const domain = clean.slice(atIndex + 1)
  const visibleLocal = local.length <= 2 ? local[0] : `${local.slice(0, 2)}`
  return `${visibleLocal}***@${domain}`
}

export const STATUSES = ['جديد', 'قيد التحضير', 'جاهز للاستلام', 'خرج للتوصيل', 'مكتمل', 'ملغي']

// تشغيل استعلامات Supabase بأمان تام وتجنب خطأ ".catch is not a function" الخاص بـ PostgrestBuilder
export function safeSb(promiseLike) {
  return Promise.resolve(promiseLike).then(
    (res) => {
      if (res?.error) console.error('Supabase response error:', res.error)
      return res
    },
    (error) => {
      console.error('Supabase query error:', error)
      return { error }
    }
  )
}
