import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore, money, ADMIN_PHONES } from '../store.jsx'
import { isSupabaseConfigured } from '../supabase.js'
import { isValidSaudiPhone, formatSaudiPhone, normalizeDigits } from '../utils/phoneUtils.js'
import { I } from '../components/icons.jsx'
import { isActiveOrder } from '../utils/orderStatus.js'
import { CustomerOrderCard, ArchivedOrder } from './AccountOrderCards.jsx'

export function Account() {
  const {
    db,
    user,
    isAdmin,
    login,
    logout,
    updateCustomerPassword,
    updateCustomerProfile,
    loginWithGoogle,
    startSignupWithEmailOtp,
    verifySignupEmailOtp,
    requestEmailPasswordReset,
    confirmEmailPasswordReset,
  } = useStore()
  const nav = useNavigate()
  const minPassLen = isSupabaseConfigured ? 6 : 4
  const pendingPostLoginRedirectRef = useRef(false)
  const [mode, setMode] = useState('login') // 'login' | 'signup' | 'verify-signup' | 'forgot' | 'verify-forgot'
  const [f, setF] = useState({ name: '', phone: '', email: '', pass: '' })
  const [otpCode, setOtpCode] = useState('')
  const [recoveryDisplay, setRecoveryDisplay] = useState('')
  const [resendCooldown, setResendCooldown] = useState(0)
  const [resetData, setResetData] = useState({ newPass: '', confirmPass: '' })
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [archiveLimit, setArchiveLimit] = useState(8)

  useEffect(() => {
    if (resendCooldown <= 0) return
    const timer = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000)
    return () => clearTimeout(timer)
  }, [resendCooldown])

  useEffect(() => {
    if (!pendingPostLoginRedirectRef.current || !user) return
    pendingPostLoginRedirectRef.current = false
    if (isAdmin || user.role === 'admin' || (!isSupabaseConfigured && ADMIN_PHONES.includes(user.phone))) {
      nav('/admin')
    } else {
      nav('/')
    }
  }, [isAdmin, nav, user])

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || loading) return
    setErr('')
    setLoading(true)
    if (mode === 'verify-signup') {
      const clean = formatSaudiPhone(f.phone)
      const res = await startSignupWithEmailOtp({
        name: f.name.trim(),
        phone: clean,
        email: f.email.trim(),
        pass: f.pass,
      })
      if (res?.error) setErr(res.error)
      else setResendCooldown(60)
    } else if (mode === 'verify-forgot') {
      const res = await requestEmailPasswordReset({ emailOrPhone: f.email })
      if (res?.error) setErr(res.error)
      else setResendCooldown(60)
    }
    setLoading(false)
  }

  // حالة تحديث كلمة المرور من إعدادات الحساب
  const [showPassModal, setShowPassModal] = useState(false)
  const [passData, setPassData] = useState({ current: '', next: '', confirm: '' })
  const [passErr, setPassErr] = useState('')
  const [passSuccess, setPassSuccess] = useState('')
  const [passLoading, setPassLoading] = useState(false)

  // حالة إضافة/تعديل رقم الجوال للحساب (خصوصاً بعد تسجيل الدخول عبر Google)
  const [showPhoneForm, setShowPhoneForm] = useState(false)
  const [phoneInput, setPhoneInput] = useState('')
  const [phoneErr, setPhoneErr] = useState('')
  const [phoneSuccess, setPhoneSuccess] = useState('')
  const [phoneLoading, setPhoneLoading] = useState(false)

  const handleSavePhone = async (e) => {
    e.preventDefault()
    setPhoneErr('')
    setPhoneSuccess('')
    const clean = formatSaudiPhone(phoneInput)
    if (!isValidSaudiPhone(clean)) {
      setPhoneErr('يرجى إدخال رقم جوال سعودي صحيح يبدأ بـ 05 ويتكون من 10 أرقام')
      return
    }
    setPhoneLoading(true)
    try {
      const errorMsg = await updateCustomerProfile({ name: user?.name, phone: clean })
      if (errorMsg) {
        setPhoneErr(errorMsg)
      } else {
        setPhoneSuccess('تم حفظ رقم الجوال في حسابك بنجاح')
        setTimeout(() => {
          setShowPhoneForm(false)
          setPhoneSuccess('')
        }, 1500)
      }
    } finally {
      setPhoneLoading(false)
    }
  }

  const handleUpdatePassword = async (e) => {
    e.preventDefault()
    setPassErr('')
    setPassSuccess('')
    const curP = String(passData.current || '').trim()
    const nextP = String(passData.next || '').trim()
    const confP = String(passData.confirm || '').trim()

    if (!curP) {
      setPassErr('يرجى إدخال كلمة المرور الحالية')
      return
    }
    if (!nextP || nextP.length < minPassLen) {
      setPassErr(`كلمة المرور الجديدة يجب ألا تقل عن ${minPassLen} خانات`)
      return
    }
    if (nextP !== confP) {
      setPassErr('كلمتا المرور غير متطابقتين')
      return
    }
    setPassLoading(true)
    try {
      const errorMsg = await updateCustomerPassword({
        customerId: user?.id,
        currentPass: curP,
        newPass: nextP,
        isForced: false,
      })
      if (errorMsg) {
        setPassErr(errorMsg)
      } else {
        setPassSuccess('تم تحديث كلمة المرور بنجاح وحفظها بحسابك')
        setPassData({ current: '', next: '', confirm: '' })
        setTimeout(() => {
          setShowPassModal(false)
          setPassSuccess('')
        }, 1800)
      }
    } catch (err) {
      console.error('Password update error:', err)
      setPassErr('حدث خطأ أثناء تحديث كلمة المرور، يرجى المحاولة مرة أخرى')
    } finally {
      setPassLoading(false)
    }
  }

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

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

    if (mode === 'login') {
      const idVal = String(f.phone || '').trim()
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
        const clean = formatSaudiPhone(idVal)
        if (!isValidSaudiPhone(clean)) {
          setErr('يرجى إدخال رقم جوال سعودي يبدأ بـ 05 أو البريد الإلكتروني المسجل')
          return
        }
      }
      setLoading(true)
      pendingPostLoginRedirectRef.current = true
      const r = await login({ identifier: idVal, pass: f.pass })
      setLoading(false)
      if (r) {
        pendingPostLoginRedirectRef.current = false
        setErr(r)
      }
      return
    }

    if (mode === 'signup') {
      const clean = formatSaudiPhone(f.phone)
      if (!f.name || !f.name.trim()) {
        setErr('يرجى إدخال الاسم الكامل')
        return
      }
      if (!isValidSaudiPhone(clean)) {
        setErr('يرجى إدخال رقم جوال سعودي يبدأ بـ 05 ويتكون من 10 أرقام')
        return
      }
      if (!f.email || !f.email.includes('@')) {
        setErr('يرجى إدخال بريد إلكتروني صحيح لإرسال رمز التحقق')
        return
      }
      if (!f.pass || String(f.pass).length < minPassLen) {
        setErr(`كلمة المرور يجب ألا تقل عن ${minPassLen} خانات`)
        return
      }
      setLoading(true)
      const res = await startSignupWithEmailOtp({
        name: f.name.trim(),
        phone: clean,
        email: f.email.trim(),
        pass: f.pass,
      })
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
      const errorMsg = await verifySignupEmailOtp({ email: f.email, code: otpCode })
      setLoading(false)
      if (errorMsg) setErr(errorMsg)
      else nav('/')
      return
    }

    if (mode === 'forgot') {
      setLoading(true)
      const res = await requestEmailPasswordReset({ emailOrPhone: f.email || f.phone })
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
      if (resetData.newPass !== resetData.confirmPass) {
        setErr('كلمتا المرور غير متطابقتين')
        return
      }
      setLoading(true)
      const errorMsg = await confirmEmailPasswordReset({
        email: f.email.includes('@') ? f.email : '',
        code: otpCode,
        newPass: resetData.newPass,
      })
      setLoading(false)
      if (errorMsg) setErr(errorMsg)
      else nav('/')
    }
  }

  if (!user) {
    return (
      <div className="container auth-page" style={{ maxWidth: 480 }}>
        <div className="page-head">
          <div className="eyebrow">حسابي</div>
          <h1>
            {mode === 'login' && 'تسجيل الدخول'}
            {mode === 'signup' && 'حساب جديد'}
            {mode === 'verify-signup' && 'توثيق البريد الإلكتروني'}
            {(mode === 'forgot' || mode === 'verify-forgot') && 'استعادة كلمة المرور'}
          </h1>
        </div>

        <form className="panel form" onSubmit={handleSubmit}>
          {(mode === 'login' || mode === 'signup') && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={loading}
              onClick={handleGoogleLogin}
              style={{
                width: '100%',
                justifyContent: 'center',
                gap: 10,
                border: '1px solid var(--line)',
                background: 'var(--card)',
                color: 'var(--cream)',
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z" />
                <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z" />
                <path fill="#FBBC05" d="M5.3 14.8c-.2-.8-.4-1.8-.4-2.8s.2-2 .4-2.8L1.6 6.4C.6 8.3 0 10.6 0 12s.6 3.7 1.6 5.6l3.7-2.8z" />
                <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 19.9 7.4 23 12 23z" />
              </svg>
              <span>المتابعة السريعة باستخدام Google</span>
            </button>
          )}

          {mode === 'signup' && (
            <>
              <div>
                <label htmlFor="an">الاسم الكامل</label>
                <input id="an" required value={f.name} onChange={set('name')} placeholder="مثال: سارة أحمد" autoFocus />
              </div>

              <div>
                <label htmlFor="ap">رقم الجوال السعودي</label>
                <div className="saudi-phone-input-wrap">
                  <span className="saudi-flag-prefix">+966</span>
                  <input
                    id="ap"
                    required
                    type="tel"
                    inputMode="numeric"
                    dir="ltr"
                    placeholder="05XXXXXXXX"
                    value={f.phone}
                    onChange={(e) => setF({ ...f, phone: normalizeDigits(e.target.value) })}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ae">البريد الإلكتروني (لإرسال رمز التحقق واستعادة الحساب)</label>
                <input
                  id="ae"
                  type="email"
                  required
                  dir="ltr"
                  placeholder="name@example.com"
                  value={f.email}
                  onChange={set('email')}
                />
              </div>

              <div>
                <label htmlFor="aw">كلمة المرور</label>
                <input
                  id="aw"
                  type="password"
                  required
                  value={f.pass}
                  onChange={set('pass')}
                  placeholder="••••••••"
                />
              </div>
            </>
          )}

          {mode === 'verify-signup' && (
            <>
              <div style={{ background: 'var(--bg-2)', padding: 16, borderRadius: 14, border: '1px dashed var(--gold-2)', textAlign: 'center' }}>
                <h3 style={{ fontSize: 16, marginBottom: 6 }}>أدخل رمز تفعيل الحساب</h3>
                <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, margin: 0 }}>
                  أرسلنا رمز التحقق إلى بريدك الإلكتروني <strong dir="ltr" style={{ color: 'var(--gold-2)' }}>{f.email}</strong> لضمان صحة البريد وتفعيل حسابك.
                </p>
              </div>
              <div>
                <label htmlFor="signup-otp">رمز التحقق المرسل لبريدك</label>
                <input
                  id="signup-otp"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={10}
                  required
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
                <label htmlFor="ap">
                  {isSupabaseConfigured ? 'البريد الإلكتروني' : 'رقم الجوال السعودي أو البريد الإلكتروني'}
                </label>
                <input
                  id="ap"
                  required
                  type={isSupabaseConfigured ? 'email' : 'text'}
                  autoComplete="email"
                  dir="ltr"
                  placeholder={isSupabaseConfigured ? 'name@example.com' : '05XXXXXXXX أو name@example.com'}
                  value={f.phone}
                  onChange={(e) => setF({ ...f, phone: isSupabaseConfigured ? e.target.value : normalizeDigits(e.target.value) })}
                />
              </div>

              <div>
                <label htmlFor="aw">كلمة المرور</label>
                <input
                  id="aw"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={f.pass}
                  onChange={set('pass')}
                  placeholder="••••••••"
                />
              </div>
            </>
          )}

          {mode === 'forgot' && (
            <>
              <div style={{ background: 'var(--bg-2)', padding: 14, borderRadius: 12, border: '1px solid var(--line)', textAlign: 'center' }}>
                <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, margin: 0 }}>
                  {isSupabaseConfigured
                    ? 'أدخل بريدك الإلكتروني المسجل وسنرسل لك فوراً رمز استعادة كلمة المرور ورابط التعيين المباشر.'
                    : 'أدخل بريدك الإلكتروني (أو رقم جوالك المسجل) وسنرسل لك فوراً رمز استعادة كلمة المرور ورابط التعيين المباشر إلى بريدك.'}
                </p>
              </div>
              <div>
                <label htmlFor="forgot-input">
                  {isSupabaseConfigured ? 'البريد الإلكتروني المسجل' : 'البريد الإلكتروني أو رقم الجوال المسجل'}
                </label>
                <input
                  id="forgot-input"
                  type={isSupabaseConfigured ? 'email' : 'text'}
                  autoComplete="email"
                  required
                  dir="ltr"
                  placeholder={isSupabaseConfigured ? 'name@example.com' : 'name@example.com أو 05XXXXXXXX'}
                  value={f.email}
                  onChange={(e) => setF({ ...f, email: isSupabaseConfigured ? e.target.value : normalizeDigits(e.target.value) })}
                  autoFocus
                />
              </div>
            </>
          )}

          {mode === 'verify-forgot' && (
            <>
              <div style={{ background: 'var(--bg-2)', padding: 14, borderRadius: 12, border: '1px dashed var(--gold-2)', textAlign: 'center' }}>
                <p style={{ fontSize: 13, color: 'var(--cream)', margin: 0 }}>
                  تم إرسال رمز الاستعادة إلى: <strong dir="ltr" style={{ color: 'var(--gold-2)' }}>{recoveryDisplay || 'بريدك الإلكتروني المسجل'}</strong>
                </p>
              </div>
              <div>
                <label htmlFor="forgot-otp">رمز الاستعادة المرسل لبريدك</label>
                <input
                  id="forgot-otp"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={10}
                  required
                  placeholder="أدخل الرمز"
                  value={otpCode}
                  onChange={(e) => setOtpCode(normalizeDigits(e.target.value).replace(/\D/g, ''))}
                  style={{ textAlign: 'center', letterSpacing: 6, fontSize: 18, fontWeight: 700 }}
                  autoFocus
                />
              </div>
              <div>
                <label htmlFor="forgot-new-pass">كلمة المرور الجديدة</label>
                <input
                  id="forgot-new-pass"
                  type="password"
                  required
                  placeholder="••••••••"
                  value={resetData.newPass}
                  onChange={(e) => setResetData({ ...resetData, newPass: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="forgot-conf-pass">تأكيد كلمة المرور الجديدة</label>
                <input
                  id="forgot-conf-pass"
                  type="password"
                  required
                  placeholder="••••••••"
                  value={resetData.confirmPass}
                  onChange={(e) => setResetData({ ...resetData, confirmPass: e.target.value })}
                />
              </div>
            </>
          )}

          {err && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>{err}</div>}

          <button className="btn btn-gold" type="submit" disabled={loading} style={{ justifyContent: 'center' }}>
            {loading
              ? 'جاري المعالجة...'
              : mode === 'login'
                ? 'دخول'
                : mode === 'signup'
                  ? 'إرسال رمز التحقق للبريد (واكسب 20 نقطة)'
                  : mode === 'verify-signup'
                    ? 'تأكيد الرمز وتفعيل الحساب'
                    : mode === 'forgot'
                      ? 'إرسال رمز الاستعادة للبريد الإلكتروني'
                      : 'حفظ كلمة المرور الجديدة والدخول'}
          </button>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', marginTop: 12 }}>
            {mode === 'login' ? (
              <>
                <button
                  type="button"
                  style={{ color: 'var(--gold-2)', fontSize: 14 }}
                  onClick={() => { setMode('signup'); setErr('') }}
                >
                  ليس لديك حساب؟ سجّل الآن (واكسب 20 نقطة ترحيبية)
                </button>
                <button
                  type="button"
                  style={{ color: 'var(--muted)', fontSize: 13 }}
                  onClick={() => { setMode('forgot'); setErr('') }}
                >
                  نسيت كلمة المرور؟ استعدها عبر بريدك الإلكتروني
                </button>
              </>
            ) : (
              <>
                {(mode === 'verify-signup' || mode === 'verify-forgot') && (
                  <button
                    type="button"
                    disabled={loading || resendCooldown > 0}
                    style={{ color: resendCooldown > 0 ? 'var(--muted)' : 'var(--gold-2)', fontSize: 13.5, fontWeight: 600 }}
                    onClick={handleResendOtp}
                  >
                    {resendCooldown > 0 ? `إعادة إرسال الرمز بعد ${resendCooldown} ثانية` : 'لم يصلك الرمز؟ إعادة إرسال رمز جديد'}
                  </button>
                )}
                <button
                  type="button"
                  style={{ color: 'var(--gold-2)', fontSize: 14 }}
                  onClick={() => { setMode(mode === 'verify-signup' ? 'signup' : 'login'); setErr('') }}
                >
                  {mode === 'verify-signup' ? 'تعديل بيانات التسجيل أو البريد' : 'العودة لتسجيل الدخول'}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    )
  }

  const mine = db.orders
    .filter((o) => o.customerId === user.id || (!o.customerId && user.phone && o.phone === user.phone))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  const activeOrders = mine.filter(isActiveOrder)
  const archivedOrders = mine.filter((order) => !isActiveOrder(order))
  const s = db.settings || {}
  const hasVerifiedPhone = isValidSaudiPhone(user?.phone || '')
  const userPts = Number(user?.points) || 0
  const redeemPointsVal = Math.max(1, Number(s.redeemPoints) || 100)
  const progress = userPts % redeemPointsVal
  const isPhoneFormVisible = showPhoneForm || (!hasVerifiedPhone && !showPassModal)
  return (
    <div className="account-page">
      <header className="account-heading">
        <div><div className="eyebrow">حسابي</div><h1>أهلاً، {user.name}</h1></div>
        <div className="account-tools">
          {user.role === 'admin' && <Link to="/admin" className="account-tool">لوحة التحكم</Link>}
          <button className="account-tool" onClick={() => { logout(); nav('/') }}>{I.out}<span>خروج</span></button>
        </div>
      </header>

      <div className="account-overview">
        <section className="account-rewards" aria-labelledby="rewards-title">
          <div className="account-rewards-heading">
            <div><h2 id="rewards-title">نقاطي</h2><p>{hasVerifiedPhone ? 'رصيدك الحالي' : 'بانتظار توثيق رقم الجوال'}</p></div>
            <div className="account-points"><strong>{user.points}</strong><span>نقطة</span></div>
          </div>
          {!hasVerifiedPhone && (
            <div style={{
              margin: '10px 0 12px',
              padding: '10px 12px',
              borderRadius: 12,
              background: 'rgba(214, 167, 106, 0.14)',
              border: '1px dashed var(--gold-2)',
              fontSize: 13,
              lineHeight: 1.6,
              color: 'var(--cream)',
            }}>
              أضف رقم جوالك السعودي أدناه لاستلام <strong>20 نقطة ترحيبية</strong> وتفعيل كسب واستبدال نقاط الولاء على طلباتك.
            </div>
          )}
          <div className="account-progress-copy">باقي <strong>{s.redeemPoints - progress}</strong> نقطة للمكافأة التالية</div>
          <div className="account-progress" role="progressbar" aria-label="التقدم للمكافأة التالية" aria-valuemin={0} aria-valuemax={s.redeemPoints} aria-valuenow={progress}>
            <span style={{ width: `${(progress / s.redeemPoints) * 100}%` }} />
          </div>
          <div className="account-reward-value"><span>كل {s.redeemPoints} نقطة تمنحك</span><strong>{money(s.redeemValue)}</strong></div>
          <Link to="/" className="account-order-now">اطلب الآن</Link>
        </section>



        {/* قسم أمان الحساب ورقم الجوال وتغيير كلمة المرور */}
        <section className="account-orders account-security" aria-labelledby="security-title">
          <div className="account-section-heading">
            <div>
              <h2 id="security-title">بيانات الحساب والأمان</h2>
              {user.email && (
                <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 0' }}>
                  البريد الإلكتروني: <span dir="ltr" style={{ fontWeight: 600 }}>{user.email}</span>
                </p>
              )}
              <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 0' }}>
                رقم الجوال:{' '}
                {hasVerifiedPhone ? (
                  <span dir="ltr" style={{ fontWeight: 600 }}>{user.phone}</span>
                ) : (
                  <span style={{ color: 'var(--gold-2)', fontWeight: 600 }}>مطلوب لتفعيل نقاط الولاء واستلام 20 نقطة ترحيبية</span>
                )}
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {hasVerifiedPhone && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    const nextOpen = !showPhoneForm
                    setShowPhoneForm(nextOpen)
                    if (nextOpen) {
                      setPhoneInput(user.phone || '')
                      setShowPassModal(false)
                    }
                    setPhoneErr('')
                    setPhoneSuccess('')
                  }}
                >
                  {showPhoneForm ? 'إلغاء' : 'تعديل الجوال'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  const nextOpen = !showPassModal
                  setShowPassModal(nextOpen)
                  if (nextOpen) setShowPhoneForm(false)
                  setPassErr('')
                  setPassSuccess('')
                }}
              >
                {showPassModal ? 'إلغاء' : 'تعديل كلمة المرور'}
              </button>
            </div>
          </div>

          {isPhoneFormVisible && (
            <form onSubmit={handleSavePhone} className="form panel" style={{ marginTop: 12, padding: 16 }}>
              <div>
                <label htmlFor="account-phone-edit">رقم الجوال السعودي</label>
                <div className="saudi-phone-input-wrap">
                  <span className="saudi-flag-prefix">+966</span>
                  <input
                    id="account-phone-edit"
                    type="tel"
                    inputMode="numeric"
                    dir="ltr"
                    required
                    placeholder="05XXXXXXXX"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(normalizeDigits(e.target.value))}
                  />
                </div>
              </div>

              {phoneErr && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>{phoneErr}</div>}
              {phoneSuccess && <div style={{ color: 'var(--green)', fontSize: 13, background: 'rgba(46, 204, 113, 0.1)', padding: '8px 12px', borderRadius: 8 }}>{phoneSuccess}</div>}

              <button className="btn btn-gold" type="submit" disabled={phoneLoading} style={{ marginTop: 6, justifyContent: 'center' }}>
                {phoneLoading
                  ? 'جاري الحفظ...'
                  : hasVerifiedPhone
                    ? 'حفظ رقم الجوال'
                    : 'حفظ الجوال وتفعيل 20 نقطة ترحيبية'}
              </button>
            </form>
          )}

          {showPassModal && (
            <form onSubmit={handleUpdatePassword} className="form panel" style={{ marginTop: 12, padding: 16 }}>
              <div>
                <label>كلمة المرور الحالية</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={passData.current}
                  onChange={(e) => setPassData({ ...passData, current: e.target.value })}
                />
              </div>

              <div>
                <label>كلمة المرور الجديدة</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={passData.next}
                  onChange={(e) => setPassData({ ...passData, next: e.target.value })}
                />
              </div>

              <div>
                <label>تأكيد كلمة المرور الجديدة</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={passData.confirm}
                  onChange={(e) => setPassData({ ...passData, confirm: e.target.value })}
                />
              </div>

              {passErr && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>{passErr}</div>}
              {passSuccess && <div style={{ color: 'var(--green)', fontSize: 13, background: 'rgba(46, 204, 113, 0.1)', padding: '8px 12px', borderRadius: 8 }}>{passSuccess}</div>}

              <button className="btn btn-gold" type="submit" disabled={passLoading} style={{ marginTop: 6, justifyContent: 'center' }}>
                {passLoading ?'جاري التحديث...' : 'حفظ كلمة المرور الجديدة'}
              </button>
            </form>
          )}
        </section>

        <section className="account-orders" id="orders" aria-labelledby="orders-title">
          <div className="account-section-heading">
            <div>
              <h2 id="orders-title">طلباتي القائمة</h2>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 0' }}>
                تابع تجهيز طلباتك الحالية واستلامها لحظة بلحظة
              </p>
            </div>
            <span>{activeOrders.length} طلب قائم</span>
          </div>

          {activeOrders.length === 0 ? (
            <div className="account-orders-empty">
              <div><strong>{mine.length ? 'لا توجد طلبات قائمة حالياً' : 'لم تطلب بعد'}</strong><p>{mine.length ? 'طلباتك السابقة محفوظة في الأرشيف أدناه.' : 'ابدأ بتجربة قهوتك المفضلة.'}</p></div>
              <Link to="/" className="btn btn-ghost">اطلب الآن</Link>
            </div>
          ) : (
            <ul className="account-active-orders">
              {activeOrders.map((o) => (
                <CustomerOrderCard key={o.id} o={o} whatsappNumber={s.whatsapp} />
              ))}
            </ul>
          )}
        </section>
        <section className="account-orders account-archive" id="order-archive" aria-labelledby="archive-title">
          <div className="account-section-heading">
            <div><h2 id="archive-title">أرشيف الطلبات</h2><p>طلباتك المكتملة والملغاة، اضغط على الطلب لعرض تفاصيله</p></div>
            <span>{archivedOrders.length} طلب سابق</span>
          </div>
          {archivedOrders.length ? (
            <>
              <ul className="account-archive-list">{archivedOrders.slice(0, archiveLimit).map((order) => <ArchivedOrder key={order.id} order={order} />)}</ul>
              {archivedOrders.length > archiveLimit && <button type="button" className="btn btn-ghost archive-load-more" onClick={() => setArchiveLimit((limit) => limit + 8)}>عرض طلبات أقدم ({archivedOrders.length - archiveLimit})</button>}
            </>
          ) : <p className="archive-empty">ستظهر طلباتك هنا بعد اكتمالها أو إلغائها.</p>}
        </section>
      </div>
    </div>
  )
}
