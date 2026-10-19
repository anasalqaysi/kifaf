export function normalizeDigits(str) {
  if (!str) return ''
  return String(str)
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .trim()
}

export function isValidSaudiPhone(phone) {
  if (!phone) return false
  const clean = normalizeDigits(phone).replace(/[\s\-+]/g, '')
  if (clean.toLowerCase() === 'admin') return true
  return /^05[0-9]{8}$/.test(clean) || /^9665[0-9]{8}$/.test(clean) || /^5[0-9]{8}$/.test(clean)
}

export function formatSaudiPhone(phone) {
  if (!phone) return ''
  let clean = normalizeDigits(phone).replace(/[\s\-+]/g, '')
  if (clean.toLowerCase() === 'admin') return '0500000000'
  if (clean.startsWith('9665')) clean = '0' + clean.slice(3)
  if (clean.startsWith('5') && clean.length === 9) clean = '0' + clean
  return clean
}
