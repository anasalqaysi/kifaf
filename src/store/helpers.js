import { generateSecureId } from '../utils/cryptoUtils.js'

export const uid = () => generateSecureId(12)

export const computeSessionProof = (customer) => {
  if (!customer?.id || !customer?.pass || !String(customer.pass).startsWith('sha256:')) return ''
  return `${customer.id}:${String(customer.pass).slice(7, 39)}`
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
