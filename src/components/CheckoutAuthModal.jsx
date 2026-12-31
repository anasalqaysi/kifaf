import { useState } from 'react'
import { useStore } from '../store.jsx'
import { isSupabaseConfigured } from '../supabase.js'
import { isValidSaudiPhone, formatSaudiPhone, normalizeDigits } from '../utils/phoneUtils.js'
import { useOverlay } from './useOverlay.js'
import { GoogleSignInButton, useOtpCooldown } from './AuthShared.jsx'

/* ---------------- نافذة تسجيل الدخول السريعة الذكية (Smart Auth Modal) ---------------- */
export function CheckoutAuthModal({ onClose, onSuccess }) {
  const dialogRef = useOverlay(onClose)
  const minPassLen = isSupabaseConfigured ? 6 : 4
  const {
    login,
    loginWithGoogle,
    startSignupWithEmailOtp,
    verifySignupEmailOtp,
    requestEmailPasswordReset,
    confirmEmailPasswordReset,
  } = useStore()
  const [mode, setMode] = useState('welcome') // 'welcome' | 'signup' | 'verify-signup' | 'login' | 'forgot' | 'verify-forgot'
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [recoveryDisplay, setRecoveryDisplay] = useState('')
  const [resendCooldown, setResendCooldown] = useOtpCooldown()
  const [resetNewPass, setResetNewPass] = useState('')
  const [resetConfirmPass, setResetConfirmPass] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || loading) return
    setErr('')
    setLoading(true)
    if (mode === 'verify-signup') {
      const cleanPhone = formatSaudiPhone(phone)
      const res = await startSignupWithEmailOtp({ name, phone: cleanPhone, email, pass })
      if (res?.error) setErr(res.error)
      else setResendCooldown(60)
    } else if (mode === 'verify-forgot') {
      const res = await requestEmailPasswordReset({ emailOrPhone: email })
      if (res?.error) setErr(res.error)
      else setResendCooldown(60)
    }
    setLoading(false)
  }

  const handleGoogleLogin = async () => {
    setErr('')
    setLoading(true)
    const errorMsg = await loginWithGoogle('/account')
    setLoading(false)
    if (errorMsg) setErr(errorMsg)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setErr('')

    if (mode === 'signup') {
      if (!name.trim()) {
        setErr('يرجى كتابة الاسم لتسجيل الطلب باسمك')
        return
      }
      const cleanPhone = formatSaudiPhone(phone)
      if (!isValidSaudiPhone(cleanPhone)) {
        setErr('يرجى إدخال رقم جوال سعودي يبدأ بـ 05 ويتكون من 10 أرقام')
        return
      }
      if (!email.trim() || !email.includes('@')) {
        setErr('يرجى إدخال بريد إلكتروني صحيح لإرسال رمز التفعيل')
        return
      }
      if (!pass || pass.length < minPassLen) {
        setErr(`كلمة المرور يجب أن لا تقل عن ${minPassLen} خانات`)
        return
      }
      setLoading(true)
      const res = await startSignupWithEmailOtp({ name, phone: cleanPhone, email, pass })
      setLoading(false)
      if (res?.error) {
        setErr(res.error)
      } else {
        setOtpCode('')
        setResendCooldown(60)
        setMode('verify-signup')
      }
      return
    }

    if (mode === 'verify-signup') {
      setLoading(true)
      const errorMsg = await verifySignupEmailOtp({ email, code: otpCode })
      setLoading(false)
      if (errorMsg) {
        setErr(errorMsg)
      } else {
        onSuccess()
      }
      return
    }

    if (mode === 'login') {
      const idVal = phone.trim()
      if (!idVal) {
        setErr(isSupabaseConfigured ? 'يرجى إدخال البريد الإلكتروني المسجل' : 'يرجى إدخال رقم الجوال أو البريد الإلكتروني')
        return
      }
      if (isSupabaseConfigured) {
        if (!idVal.includes('@')) {
          setErr('يرجى إدخال البريد الإلكتروني المسجل أو تسجيل الدخول عبر Google')
          return
        }
      } else if (!idVal.includes('@')) {
        const cleanPhone = formatSaudiPhone(idVal)
        if (!isValidSaudiPhone(cleanPhone)) {
          setErr('يرجى إدخال رقم جوال سعودي يبدأ بـ 05 أو البريد الإلكتروني')
          return
        }
      }
      if (!pass || pass.length < minPassLen) {
        setErr(`كلمة المرور يجب أن لا تقل عن ${minPassLen} خانات`)
        return
      }
      setLoading(true)
      const errorMsg = await login({ identifier: idVal, pass })
      setLoading(false)
      if (errorMsg) {
        setErr(errorMsg)
      } else {
        onSuccess()
      }
      return
    }

    if (mode === 'forgot') {
      setLoading(true)
      const res = await requestEmailPasswordReset({ emailOrPhone: email || phone })
      setLoading(false)
      if (res?.error) {
        setErr(res.error)
      } else {
        setRecoveryDisplay(res?.maskedEmail || 'بريدك الإلكتروني المسجل')
        setOtpCode('')
        setResendCooldown(60)
        setMode('verify-forgot')
      }
      return
    }

    if (mode === 'verify-forgot') {
      if (resetNewPass !== resetConfirmPass) {
        setErr('كلمتا المرور غير متطابقتين')
        return
      }
      setLoading(true)
      const errorMsg = await confirmEmailPasswordReset({
        email: email.includes('@') ? email : '',
        code: otpCode,
        newPass: resetNewPass,
      })
      setLoading(false)
      if (errorMsg) {
        setErr(errorMsg)
      } else {
        onSuccess()
      }
    }
  }

  return (
    <div className="modal" onClick={onClose} role="dialog" aria-modal="true" aria-label="تسجيل الدخول لإتمام الطلب">
      <div className="box checkout-auth-box" ref={dialogRef} tabIndex={-1} aria-label="تسجيل الدخول لإتمام الطلب" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="dialog-close dialog-close-corner" onClick={onClose} aria-label="إغلاق النافذة">✕</button>
        <div className="checkout-auth-header">
          <div className="eyebrow">خطوة سريعة لتأكيد طلبك</div>
          <h3>
            {mode === 'welcome' && 'سجّل دخولك لمتابعة الطلب'}
            {mode === 'signup' && 'إنشاء حساب بالبريد الإلكتروني'}
            {mode === 'verify-signup' && 'تأكيد البريد الإلكتروني'}
            {mode === 'login' && 'تسجيل الدخول'}
            {(mode === 'forgot' || mode === 'verify-forgot') && 'استعادة كلمة المرور'}
          </h3>
          <p className="checkout-auth-sub">
            {mode === 'welcome'
              ? 'لحفظ طلبك، تتبعه لحظياً، وكسب نقاط الولاء.'
              : mode === 'signup'
                ? 'أدخل بياناتك لإرسال رمز التفعيل إلى بريدك الإلكتروني.'
                : mode === 'login'
                  ? 'أدخل بريدك الإلكتروني وكلمة المرور للمتابعة.'
                  : 'أكمل الخطوة التالية لتأكيد طلبك.'}
          </p>
        </div>

        {mode === 'welcome' && (
          <div className="checkout-auth-welcome">
            <GoogleSignInButton
              className="btn checkout-auth-google-btn"
              disabled={loading}
              onClick={handleGoogleLogin}
              label="المتابعة باستخدام Google"
              iconSize={20}
            />

            <div className="checkout-auth-divider" aria-hidden="true">
              <span>أو</span>
            </div>

            <button
              type="button"
              className="btn btn-ghost checkout-auth-email-btn"
              disabled={loading}
              onClick={() => { setMode('signup'); setErr('') }}
            >
              إنشاء حساب بالبريد الإلكتروني
            </button>

            <button
              type="button"
              className="checkout-auth-login-link"
              disabled={loading}
              onClick={() => { setMode('login'); setErr('') }}
            >
              لدي حساب مسبقاً — تسجيل الدخول
            </button>

            {err && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>{err}</div>}
          </div>
        )}

        {mode !== 'welcome' && (
        <form onSubmit={handleSubmit} className="form">
          {mode === 'signup' && (
            <>
              <div>
                <label htmlFor="checkout-name">الاسم الكامل</label>
                <input
                  id="checkout-name"
                  autoComplete="name"
                  placeholder="مثال: محمد السعيد"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
              </div>

              <div>
                <label htmlFor="checkout-phone">رقم الجوال السعودي (للتواصل والتسليم)</label>
                <div className="saudi-phone-input-wrap">
                  <span className="saudi-flag-prefix">+966</span>
                  <input
                    id="checkout-phone"
                    autoComplete="tel-national"
                    type="tel"
                    inputMode="numeric"
                    dir="ltr"
                    placeholder="05XXXXXXXX"
                    value={phone}
                    onChange={(e) => setPhone(normalizeDigits(e.target.value))}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="checkout-email">البريد الإلكتروني (لإرسال رمز التفعيل)</label>
                <input
                  id="checkout-email"
                  type="email"
                  autoComplete="email"
                  dir="ltr"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="checkout-password">كلمة المرور</label>
                <input
                  id="checkout-password"
                  autoComplete="new-password"
                  type="password"
                  placeholder="••••••••"
                  value={pass}
                  onChange={(e) => setPass(e.target.value)}
                />
              </div>
            </>
          )}

          {mode === 'verify-signup' && (
            <>
              <div style={{ background: 'var(--bg-2)', padding: 14, borderRadius: 12, border: '1px dashed var(--gold-2)', textAlign: 'center' }}>
                <p style={{ margin: '0 0 6px', fontSize: 13.5, color: 'var(--cream)' }}>
                  أرسلنا رمز التحقق إلى بريدك الإلكتروني:
                </p>
                <strong dir="ltr" style={{ color: 'var(--gold-2)', fontSize: 14 }}>{email}</strong>
              </div>
              <div>
                <label htmlFor="checkout-signup-otp">رمز التحقق المرسل لبريدك</label>
                <input
                  id="checkout-signup-otp"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={10}
                  placeholder="أدخل الرمز"
                  value={otpCode}
                  onChange={(e) => setOtpCode(normalizeDigits(e.target.value).replace(/\D/g, ''))}
                  style={{ textAlign: 'center', letterSpacing: 6, fontSize: 20, fontWeight: 700 }}
                  autoFocus
                />
              </div>
            </>
          )}

          {mode === 'login' && (
            <>
              <div>
                <label htmlFor="checkout-login-id">
                  {isSupabaseConfigured ? 'البريد الإلكتروني' : 'رقم الجوال السعودي أو البريد الإلكتروني'}
                </label>
                <input
                  id="checkout-login-id"
                  type={isSupabaseConfigured ? 'email' : 'text'}
                  autoComplete="email"
                  dir="ltr"
                  placeholder={isSupabaseConfigured ? 'name@example.com' : '05XXXXXXXX أو name@example.com'}
                  value={phone}
                  onChange={(e) => setPhone(isSupabaseConfigured ? e.target.value : normalizeDigits(e.target.value))}
                />
              </div>
              <div>
                <label htmlFor="checkout-password">كلمة المرور</label>
                <input
                  id="checkout-password"
                  autoComplete="current-password"
                  type="password"
                  placeholder="••••••••"
                  value={pass}
                  onChange={(e) => setPass(e.target.value)}
                />
              </div>
              <div style={{ textAlign: 'center', marginTop: -4 }}>
                <button
                  type="button"
                  onClick={() => { setMode('forgot'); setErr('') }}
                  style={{ fontSize: 12.5, color: 'var(--gold-2)', textDecoration: 'underline', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  نسيت كلمة المرور؟ استعدها الآن عبر بريدك الإلكتروني
                </button>
              </div>
            </>
          )}

          {mode === 'forgot' && (
            <div>
              <label htmlFor="checkout-forgot-email">
                {isSupabaseConfigured ? 'البريد الإلكتروني المسجل' : 'البريد الإلكتروني أو رقم الجوال المسجل'}
              </label>
              <input
                id="checkout-forgot-email"
                type={isSupabaseConfigured ? 'email' : 'text'}
                autoComplete="email"
                dir="ltr"
                placeholder={isSupabaseConfigured ? 'name@example.com' : 'name@example.com أو 05XXXXXXXX'}
                value={email}
                onChange={(e) => setEmail(isSupabaseConfigured ? e.target.value : normalizeDigits(e.target.value))}
                autoFocus
              />
            </div>
          )}

          {mode === 'verify-forgot' && (
            <>
              <div>
                <label htmlFor="checkout-recovery-otp">رمز الاستعادة المرسل إلى ({recoveryDisplay || 'بريدك الإلكتروني المسجل'})</label>
                <input
                  id="checkout-recovery-otp"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={10}
                  placeholder="أدخل الرمز"
                  value={otpCode}
                  onChange={(e) => setOtpCode(normalizeDigits(e.target.value).replace(/\D/g, ''))}
                  style={{ textAlign: 'center', letterSpacing: 6, fontSize: 18, fontWeight: 700 }}
                  autoFocus
                />
              </div>
              <div>
                <label htmlFor="checkout-reset-new">كلمة المرور الجديدة</label>
                <input
                  id="checkout-reset-new"
                  type="password"
                  placeholder="••••••••"
                  value={resetNewPass}
                  onChange={(e) => setResetNewPass(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="checkout-reset-confirm">تأكيد كلمة المرور الجديدة</label>
                <input
                  id="checkout-reset-confirm"
                  type="password"
                  placeholder="••••••••"
                  value={resetConfirmPass}
                  onChange={(e) => setResetConfirmPass(e.target.value)}
                />
              </div>
            </>
          )}

          {err && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>{err}</div>}

          <div className="actions" style={{ marginTop: 12 }}>
            <button className="btn btn-gold" type="submit" disabled={loading} style={{ width: '100%', justifyContent: 'center' }}>
              {loading
                ? 'جاري التحقق...'
                : mode === 'signup'
                  ? 'إرسال رمز التفعيل للبريد'
                  : mode === 'verify-signup'
                    ? 'تأكيد الرمز ومتابعة الدفع'
                    : mode === 'login'
                      ? 'دخول ومتابعة الدفع'
                      : mode === 'forgot'
                        ? 'إرسال رمز استعادة كلمة المرور'
                        : 'حفظ كلمة المرور الجديدة والدخول'}
            </button>
            {(mode === 'verify-signup' || mode === 'verify-forgot') && (
              <button
                className="btn btn-ghost"
                type="button"
                disabled={loading || resendCooldown > 0}
                onClick={handleResendOtp}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                {resendCooldown > 0 ? `إعادة إرسال الرمز بعد ${resendCooldown} ثانية` : 'إعادة إرسال رمز جديد'}
              </button>
            )}
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => {
                setErr('')
                if (mode === 'verify-signup') setMode('signup')
                else if (mode === 'forgot' || mode === 'verify-forgot') setMode('login')
                else setMode('welcome')
              }}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              رجوع
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  )
}
