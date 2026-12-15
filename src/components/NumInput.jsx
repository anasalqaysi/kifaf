import { useState } from 'react'

/**
 * تحويل الأرقام العربية الهندية (٠-٩) والفارسية (۰-۹) إلى أرقام إنجليزية (0-9) وتنظيف الإدخال الرقمي
 */
export function sanitizeLatinNumber(raw, { allowDecimal = true, allowNegative = false } = {}) {
  let s = String(raw ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫،]/g, '.')

  s = s.replace(allowNegative ? /[^0-9.-]/g : /[^0-9.]/g, '')

  if (!allowDecimal) {
    s = s.replace(/\./g, '')
  } else {
    const firstDot = s.indexOf('.')
    if (firstDot !== -1) {
      s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '')
    }
  }

  if (allowNegative && s.includes('-')) {
    const isNeg = s.startsWith('-')
    s = (isNeg ? '-' : '') + s.replace(/-/g, '')
  }

  return s
}

/**
 * حقل إدخال رقمي يعرض ويكتب الأرقام الإنجليزية (0-9) دائماً بنسبة 100%
 * يتجاوز فرض متصفحات Chrome/Edge للأرقام العربية الهندية (٠-٩) على أنظمة ويندوز العربية
 */
export function NumInput({
  value,
  onChange,
  min,
  max,
  step,
  onFocus,
  onBlur,
  ...rest
}) {
  const allowNegative = min === undefined || Number(min) < 0
  const allowDecimal = step !== '1' && step !== 1
  const propStr = value === null || value === undefined ? '' : String(value)

  // أثناء التركيز نحتفظ بالنص الخام للسماح بكتابة الفاصلة العشرية مثل "12." أو مسح الحقل بسلاسة
  const [draft, setDraft] = useState(null)
  const displayValue = draft !== null ? draft : propStr

  const emitChange = (e, nextVal) => {
    if (!onChange) return
    onChange({
      ...e,
      target: {
        ...e.target,
        type: 'number',
        value: nextVal,
        name: rest.name || e.target.name,
      },
      currentTarget: {
        ...e.currentTarget,
        type: 'number',
        value: nextVal,
        name: rest.name || e.currentTarget.name,
      },
    })
  }

  const handleFocus = (e) => {
    setDraft(propStr)
    onFocus?.(e)
  }

  const handleChange = (e) => {
    const cleaned = sanitizeLatinNumber(e.target.value, { allowDecimal, allowNegative })
    setDraft(cleaned)
    emitChange(e, cleaned)
  }

  const handleBlur = (e) => {
    const current = draft !== null ? draft : propStr
    setDraft(null)
    if (current !== '') {
      let num = Number(current)
      if (!Number.isNaN(num)) {
        if (min !== undefined && num < Number(min)) num = Number(min)
        if (max !== undefined && num > Number(max)) num = Number(max)
        const clampedStr = String(num)
        if (clampedStr !== current) {
          emitChange(e, clampedStr)
        }
      }
    }
    onBlur?.(e)
  }

  return (
    <input
      {...rest}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      lang="en-US"
      dir="ltr"
      value={displayValue}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  )
}
