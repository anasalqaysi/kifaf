import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../store.jsx'
import { isSupabaseConfigured } from '../supabase.js'
import { normalizeDigits } from '../utils/phoneUtils.js'

export function ResetPasswordPage() {
  const { confirmEmailPasswordReset } = useStore()
  const nav = useNavigate()
  const minPassLen = isSupabaseConfigured ? 6 : 4
  const [email, setEmail] = useState(() => {
    if (typeof window === 'undefined') return ''
    return new URLSearchParams(window.location.search).get('email') || ''
  })
  const [code, setCode] = useState('')
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [err, setErr] = useState('')
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)
  const navTimerRef = useRef(null)

  useEffect(() => () => {
    clearTimeout(navTimerRef.current)
  }, [])

  const handleReset = async (e) => {
    e.preventDefault()
    setErr('')
    if (!newPass || newPass.length < minPassLen) {
      setErr(`كلمة المرور الجديدة يجب ألا تقل عن ${minPassLen} خانات`)
      return
    }
    if (newPass !== confirmPass) {
      setErr('كلمتا المرور غير متطابقتين')
      return
    }
    setLoading(true)
    const errorMsg = await confirmEmailPasswordReset({
      email,
      code,
      newPass,
      viaRecoveryLink: !code.trim(),
    })
    setLoading(false)
    if (errorMsg) {
      setErr(errorMsg)
    } else {
      setSuccess(true)
      clearTimeout(navTimerRef.current)
      navTimerRef.current = setTimeout(() => nav('/account'), 1500)
    }
  }

  return (
    <div className="container auth-page" style={{ maxWidth: 480, padding: '48px 0' }}>
      <div className="page-head" style={{ textAlign: 'center' }}>
        <div className="eyebrow">استعادة الوصول لحسابك</div>
        <h1>تعيين كلمة مرور جديدة</h1>
        <p style={{ color: 'var(--muted)', fontSize: 14 }}>
          أدخل كلمة المرور الجديدة الخاصة بحسابك في مقهى كفاف
        </p>
      </div>

      <form className="panel form" onSubmit={handleReset}>
        <div>
          <label htmlFor="rp-email">البريد الإلكتروني المسجل (اختياري عند الدخول من رابط الرسالة)</label>
          <input
            id="rp-email"
            type="email"
            required={Boolean(code.trim())}
            dir="ltr"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="rp-code">رمز التحقق من الإيميل (اختياري إذا فتحت الصفحة من رابط الرسالة)</label>
          <input
            id="rp-code"
            type="text"
            inputMode="numeric"
            dir="ltr"
            maxLength={10}
            placeholder="أدخل الرمز"
            value={code}
            onChange={(e) => setCode(normalizeDigits(e.target.value).replace(/\D/g, ''))}
            style={{ textAlign: 'center', letterSpacing: 6, fontWeight: 700 }}
          />
        </div>

        <div>
          <label htmlFor="rp-new">كلمة المرور الجديدة</label>
          <input
            id="rp-new"
            type="password"
            required
            placeholder="••••••••"
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="rp-confirm">تأكيد كلمة المرور الجديدة</label>
          <input
            id="rp-confirm"
            type="password"
            required
            placeholder="••••••••"
            value={confirmPass}
            onChange={(e) => setConfirmPass(e.target.value)}
          />
        </div>

        {err && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>{err}</div>}
        {success && (
          <div style={{ padding: '10px 12px', background: 'rgba(31, 138, 76, 0.1)', color: 'var(--green)', borderRadius: 10, textAlign: 'center', fontWeight: 600 }}>
            تم تعيين كلمة المرور الجديدة بنجاح! جاري تحويلك لحسابك...
          </div>
        )}

        <button className="btn btn-gold" type="submit" disabled={loading} style={{ justifyContent: 'center' }}>
          {loading ? 'جاري حفظ كلمة المرور...' : 'حفظ كلمة المرور الجديدة والدخول'}
        </button>

        <Link to="/account" className="btn btn-ghost" style={{ justifyContent: 'center', textAlign: 'center' }}>
          العودة لتسجيل الدخول
        </Link>
      </form>
    </div>
  )
}
