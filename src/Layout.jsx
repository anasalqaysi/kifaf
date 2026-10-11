import { useState, useEffect, useRef } from 'react'
import { NavLink, Outlet, Link, useNavigate, useLocation } from 'react-router-dom'
import { useStore, money, isValidSaudiPhone, formatSaudiPhone, normalizeDigits } from './store.jsx'
import { I } from './icons.jsx'
import { calculateOrderTotal, formatAmount } from './pricing.js'
import {
  getOrderStatusNotification,
  sendCustomerNotification,
} from './notifications.js'
import { DeliveryMap } from './DeliveryMap.jsx'
import { useOverlay } from './useOverlay.js'
import { isActiveOrder } from './orderStatus.js'


/* ---------------- نافذة تسجيل الدخول السريعة الذكية (Smart Auth Modal) ---------------- */
function CheckoutAuthModal({ onClose, onSuccess }) {
  const dialogRef = useOverlay(onClose)
  const { db, signup, login } = useStore()
  const [mode, setMode] = useState('signup') // 'signup' | 'login'
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [pass, setPass] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = (e) => {
    e.preventDefault()
    setErr('')
    const cleanPhone = formatSaudiPhone(phone)
    if (!isValidSaudiPhone(cleanPhone)) {
      setErr('يرجى إدخال رقم جوال سعودي يبدأ بـ 05 ويتكون من 10 أرقام')
      return
    }
    if (!pass || pass.length < 4) {
      setErr('كلمة المرور يجب أن لا تقل عن 4 خانات')
      return
    }
    if (mode === 'signup' && !name.trim()) {
      setErr('يرجى كتابة الاسم لتسجيل الطلب باسمك')
      return
    }

    setLoading(true)
    const errorMsg = mode === 'signup'
      ? signup({ name, phone: cleanPhone, pass })
      : login({ phone: cleanPhone, pass })

    setLoading(false)
    if (errorMsg) {
      setErr(errorMsg)
    } else {
      onSuccess()
    }
  }

  const cafeWa = (db.settings?.whatsapp || '966500000000').replace(/[^0-9]/g, '')

  return (
    <div className="modal" onClick={onClose} role="dialog" aria-modal="true" aria-label="تسجيل الدخول لإتمام الطلب">
      <div className="box checkout-auth-box" ref={dialogRef} tabIndex={-1} aria-label="تسجيل الدخول لإتمام الطلب" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="dialog-close dialog-close-corner" onClick={onClose} aria-label="إغلاق النافذة">✕</button>
        <div className="checkout-auth-header">
          <div className="eyebrow">خطوة سريعة لتأكيد طلبك</div>
          <h3>{mode === 'signup' ? 'إنشاء حساب لتتبع الطلب' : 'تسجيل الدخول'}</h3>
          <p className="checkout-auth-sub">
            سجّل دخولك لحفظ طلبك، تتبعه لحظياً عبر شريط التقدم، وكسب نقاط الولاء.
          </p>
        </div>

        {mode === 'signup' && (
          <div className="signup-perk-banner">
            <span style={{ fontSize: 20 }}>🎁</span>
            <div>
              <strong>20 نقطة ترحيبية مجاناً!</strong>
              <p>ستُضاف لحسابك فوراً لتستفيد منها في خصومات طلباتك القادمة.</p>
            </div>
          </div>
        )}

        <div className="sub-tabs" style={{ marginBottom: 18 }}>
          <button
            type="button"
            className={`chip ${mode === 'signup' ? 'on' : ''}`}
            onClick={() => { setMode('signup'); setErr('') }}
          >
            عميل جديد
          </button>
          <button
            type="button"
            className={`chip ${mode === 'login' ? 'on' : ''}`}
            onClick={() => { setMode('login'); setErr('') }}
          >
            لدي حساب مسبقاً
          </button>
        </div>

        <form onSubmit={handleSubmit} className="form">
          {mode === 'signup' && (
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
          )}

          <div>
            <label htmlFor="checkout-phone">رقم الجوال السعودي (للتواصل والتسليم)</label>
            <div className="saudi-phone-input-wrap">
              <span className="saudi-flag-prefix">🇸🇦 +966</span>
              <input
                id="checkout-phone"
                autoComplete="tel-national"
                type="tel"
                inputMode="numeric"
                dir="ltr"
                placeholder="05XXXXXXXX"
                value={phone}
                onChange={(e) => {
                  const val = normalizeDigits(e.target.value)
                  setPhone(val)
                }}
              />
            </div>
            <small style={{ color: 'var(--muted)', fontSize: 12, marginTop: 4, display: 'block' }}>
              يجب أن يبدأ بـ 05 ومكون من 10 أرقام
            </small>
          </div>

          <div>
            <label htmlFor="checkout-password">كلمة المرور (لحفظ حسابك)</label>
            <input
              id="checkout-password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              type="password"
              placeholder="••••••••"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
            />
          </div>

          {err && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>{err}</div>}

          {mode === 'login' && (
            <div style={{ textAlign: 'center', marginTop: -4 }}>
              <a
                href={`https://wa.me/${cafeWa}?text=${encodeURIComponent('مرحباً مقهى كفاف ☕، نسيت كلمة المرور لحسابي وأرغب في استعادته.')}`}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 12.5, color: 'var(--muted)', textDecoration: 'underline' }}
              >
                نسيت كلمة المرور؟ تواصل مع الإدارة عبر واتساب لاستعادتها
              </a>
            </div>
          )}

          <div className="actions" style={{ marginTop: 12 }}>
            <button className="btn btn-gold" type="submit" disabled={loading} style={{ width: '100%', justifyContent: 'center' }}>
              {loading ? 'جاري التحقق...' : (mode === 'signup' ? 'تسجيل ومتابعة الدفع' : 'دخول ومتابعة الدفع')}
            </button>
            <button className="btn btn-ghost" type="button" onClick={onClose} style={{ width: '100%', justifyContent: 'center' }}>
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

/* ---------------- نافذة بوابة الدفع وتأكيد الطلب (Payment Gateway Modal) ---------------- */
function PaymentModal({ total, customerName, customerPhone, type, onConfirm, onClose }) {
  const [method, setMethod] = useState('apple_pay') // 'apple_pay' | 'card' | 'cash'
  const [phoneConfirm, setPhoneConfirm] = useState(customerPhone)
  const [isEditingPhone, setIsEditingPhone] = useState(false)
  const [cardNumber, setCardNumber] = useState('')
  const [cardExpiry, setCardExpiry] = useState('')
  const [cardCvv, setCardCvv] = useState('')
  const [processing, setProcessing] = useState(false)
  const submittingRef = useRef(false)
  const [err, setErr] = useState('')

  const handlePay = async (e) => {
    e.preventDefault()
    if (submittingRef.current) return
    setErr('')
    const cleanPhone = formatSaudiPhone(phoneConfirm)
    if (!isValidSaudiPhone(cleanPhone)) {
      setErr('تأكد من صحة رقم الجوال (يجب أن يبدأ بـ 05 و10 أرقام)')
      return
    }
    if (method === 'card') {
      if (cardNumber.replace(/\s/g, '').length < 16) {
        setErr('أدخل رقم بطاقة مدى أو البطاقة الائتمانية المكون من 16 رقماً')
        return
      }
      if (!cardExpiry || !cardExpiry.includes('/')) {
        setErr('أدخل تاريخ انتهاء البطاقة (شهر/سنة)')
        return
      }
      if (cardCvv.length < 3) {
        setErr('أدخل رمز الأمان CVV خلف البطاقة')
        return
      }
    }

    submittingRef.current = true
    setProcessing(true)
    try {
      await onConfirm({ paymentMethod: method, confirmedPhone: cleanPhone })
    } catch (error) {
      setErr(error.message || 'تعذر حفظ الطلب، حاول مجدداً')
    } finally {
      submittingRef.current = false
      setProcessing(false)
    }
  }

  const dialogRef = useOverlay(() => { if (!submittingRef.current) onClose() })

  return (
    <div className="modal" onClick={() => { if (!processing) onClose() }} role="dialog" aria-modal="true" aria-label="إتمام الطلب والدفع" aria-busy={processing}>
      <div className="box payment-modal-box" ref={dialogRef} tabIndex={-1} aria-label="إتمام الطلب والدفع" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="dialog-close dialog-close-corner" disabled={processing} onClick={onClose} aria-label="إغلاق النافذة">✕</button>
        <div className="payment-modal-header">
          <div className="eyebrow">إتمام الطلب والدفع</div>
          <h3>بوابة الدفع الإلكتروني</h3>
        </div>

        {/* مراجعة رقم التواصل للتسليم لمنع الأخطاء المطبعية */}
        <div className="phone-review-card">
          <div className="phone-review-icon">📱</div>
          <div className="phone-review-details">
            <span className="phone-review-label">
              المستلم: <strong>{customerName}</strong> — رقم التواصل والتسليم:
            </span>
            {!isEditingPhone ? (
              <div className="phone-review-number-row">
                <strong dir="ltr">{phoneConfirm}</strong>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '2px 8px', fontSize: 12 }}
                  onClick={() => setIsEditingPhone(true)}
                >
                  تعديل الرقم
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <input
                  aria-label="تعديل رقم جوال المستلم"
                  type="tel"
                  dir="ltr"
                  value={phoneConfirm}
                  onChange={(e) => setPhoneConfirm(e.target.value)}
                  style={{ padding: '4px 8px', fontSize: 13 }}
                  autoFocus
                />
                <button
                  type="button"
                  className="btn btn-gold btn-sm"
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => setIsEditingPhone(false)}
                >
                  حفظ
                </button>
              </div>
            )}
            <small style={{ color: 'var(--muted)', fontSize: 12 }}>
              سيتواصل معك الباريستا / الكابتن عبر هذا الرقم عند جاهزية الطلب
            </small>
          </div>
        </div>

        {/* اختيار وسيلة الدفع */}
        <div className="payment-methods-section">
          <label style={{ fontWeight: 600, marginBottom: 10, color: 'var(--cream)' }}>اختر وسيلة الدفع:</label>

          <div className="payment-options-grid">
            {/* Apple Pay */}
            <button
              type="button"
              disabled={processing}
              className={`payment-option-card ${method === 'apple_pay' ? 'selected' : ''}`}
              onClick={() => setMethod('apple_pay')}
            >
              <div className="payment-option-radio"><span /></div>
              <div className="payment-apple-pill"> Pay</div>
              <span className="payment-option-name">Apple Pay</span>
            </button>

            {/* Mada / Card */}
            <button
              type="button"
              disabled={processing}
              className={`payment-option-card ${method === 'card' ? 'selected' : ''}`}
              onClick={() => setMethod('card')}
            >
              <div className="payment-option-radio"><span /></div>
              <div className="payment-cards-icons">
                <span className="mada-badge">مدى</span>
                <span className="visa-badge">VISA</span>
              </div>
              <span className="payment-option-name">بطاقة بنكية / مدى</span>
            </button>

            {/* Cash on pickup/delivery */}
            <button
              type="button"
              disabled={processing}
              className={`payment-option-card ${method === 'cash' ? 'selected' : ''}`}
              onClick={() => setMethod('cash')}
            >
              <div className="payment-option-radio"><span /></div>
              <div className="cash-icon-wrap">💵</div>
              <span className="payment-option-name">
                {type === 'delivery' ? 'الدفع عند الاستلام' : 'الدفع عند الوصول للفرع'}
              </span>
            </button>
          </div>

          {/* نموذج إدخال البطاقة في حال اختيار البطاقة البنكية */}
          {method === 'card' && (
            <div className="card-form-embedded">
              <div>
                <label htmlFor="payment-card-number">رقم البطاقة (مدى / فيزا / ماستركارد)</label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="payment-card-number"
                    type="tel"
                    dir="ltr"
                    maxLength={19}
                    placeholder="0000 0000 0000 0000"
                    value={cardNumber}
                    onChange={(e) => {
                      const v = e.target.value.replace(/\s+/g, '').replace(/[^0-9]/gi, '')
                      const matches = v.match(/\d{4,16}/g)
                      const match = (matches && matches[0]) || ''
                      const parts = []
                      for (let i = 0, len = match.length; i < len; i += 4) {
                        parts.push(match.substring(i, i + 4))
                      }
                      setCardNumber(parts.length ? parts.join(' ') : v)
                    }}
                  />
                  <span style={{ position: 'absolute', left: 12, top: 11, opacity: .7 }}>{I.card}</span>
                </div>
              </div>
              <div className="two compact-fields" style={{ marginTop: 10 }}>
                <div>
                  <label htmlFor="payment-card-expiry">تاريخ الانتهاء</label>
                  <input
                    id="payment-card-expiry"
                    type="tel"
                    dir="ltr"
                    maxLength={5}
                    placeholder="MM/YY"
                    value={cardExpiry}
                    onChange={(e) => {
                      let v = e.target.value.replace(/[^0-9]/g, '')
                      if (v.length > 2) v = v.substring(0, 2) + '/' + v.substring(2, 4)
                      setCardExpiry(v)
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="payment-card-cvv">رمز الأمان (CVV)</label>
                  <input
                    id="payment-card-cvv"
                    type="password"
                    dir="ltr"
                    maxLength={4}
                    placeholder="123"
                    value={cardCvv}
                    onChange={(e) => setCardCvv(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {err && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8, marginTop: 12 }}>{err}</div>}

        {/* إجمالي الدفع والزر النهائي */}
        <div className="payment-checkout-footer">
          <div className="payment-total-row">
            <span>المبلغ الإجمالي للدفع:</span>
            <strong>{money(total)}</strong>
          </div>

          <button
            type="button"
            className={`btn ${method === 'apple_pay' ? 'btn-apple-pay' : 'btn-gold'}`}
            disabled={processing}
            onClick={handlePay}
            style={{ width: '100%', minHeight: 48, fontSize: 16, justifyContent: 'center' }}
          >
            {processing ? (
              <span>جاري تأكيد الدفع والطلب...</span>
            ) : method === 'apple_pay' ? (
              <span>الدفع السريع عبر Pay</span>
            ) : (
              <span>تأكيد الدفع ({money(total)})</span>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

function CartDrawer() {
  const s = useStore()
  const nav = useNavigate()
  const { db, user, cartLines, cartSubtotal, setQty, setCartOpen, refreshDeliveryConfig } = s
  const drawerRef = useOverlay(() => setCartOpen(false))
  const name = user?.name || ''
  const phone = user?.phone || ''
  const [type, setType] = useState('pickup')
  const [note, setNote] = useState('')
  const [code, setCode] = useState('')
  const [cp, setCp] = useState(null)
  const [msg, setMsg] = useState('')
  const [usePts, setUsePts] = useState(false)
  const [showAuthModal, setShowAuthModal] = useState(false)
  const [showPaymentModal, setShowPaymentModal] = useState(false)

  // جلب أحدث نطاقات وإعدادات التوصيل وموقع الفرع مباشرة من السيرفر
  useEffect(() => {
    if (typeof refreshDeliveryConfig === 'function') {
      refreshDeliveryConfig()
    }
  }, [type]) // eslint-disable-line

  // بيانات الموقع ونطاق التوصيل الجغرافي
  const [address, setAddress] = useState('')
  const [deliveryLocation, setDeliveryLocation] = useState(null)
  const [deliveryZone, setDeliveryZone] = useState(null)
  const [customDeliveryFee, setCustomDeliveryFee] = useState(null)
  const [isDeliveryCovered, setIsDeliveryCovered] = useState(true)

  const handleLocationChange = (info) => {
    if (!info) return
    setDeliveryLocation({ lat: Number(info.lat), lng: Number(info.lng) })
    setDeliveryZone(info.zone || null)
    if (typeof info.fee === 'number' && !isNaN(info.fee)) {
      setCustomDeliveryFee(info.fee)
    } else {
      setCustomDeliveryFee(null)
    }
    setIsDeliveryCovered(Boolean(info.isCovered))
  }

  const hasPickedLocation = Boolean(deliveryLocation?.lat && deliveryLocation?.lng)
  const couponDiscount = cp?.discount || 0
  const userPoints = Number(user?.points) || 0
  const redeemPoints = Math.max(1, Number(db?.settings?.redeemPoints) || 100)
  const redeemValue = Math.max(1, Number(db?.settings?.redeemValue) || 10)
  const blocks = user ? Math.floor(userPoints / redeemPoints) : 0

  // رسوم التوصيل الفعلية: لا تضاف للإجمالي ولا تظهر إلا بعد اختيار العميل لموقعه
  const effectiveDeliveryFee = type === 'delivery'
    ? (hasPickedLocation && typeof customDeliveryFee === 'number' ? customDeliveryFee : 0)
    : 0

  const { pointsDiscount: ptsDisc, total } = calculateOrderTotal({
    subtotal: cartSubtotal,
    type,
    deliveryFee: effectiveDeliveryFee,
    couponDiscount,
    points: userPoints,
    usePoints: usePts,
    redeemPoints,
    redeemValue,
  })

  const checkCoupon = () => {
    const r = s.applyCoupon(code, cartSubtotal)
    if (r.error) { setCp(null); setMsg(r.error) } else { setCp(r); setMsg('') }
  }

  // عند الضغط على الانتقال للدفع: التحقق من تحديد الموقع وتغطية التوصيل وتسجيل الدخول
  const handleProceed = () => {
    if (cartLines.length === 0) return
    if (type === 'delivery') {
      if (!hasPickedLocation) {
        s.notify('يرجى تحديد موقع التوصيل على الخريطة أولاً 📍')
        return
      }
      if (!isDeliveryCovered) {
        s.notify('نعتذر، موقعك المحدد خارج نطاقات التوصيل المدعومة حالياً')
        return
      }
    }
    if (!user) {
      setShowAuthModal(true)
    } else {
      setShowPaymentModal(true)
    }
  }

  // تنفيذ الطلب بعد نجاح الدفع
  const handleCompleteOrder = async ({ paymentMethod, confirmedPhone }) => {
    const currentName = user?.name || name || 'عميل كفاف'
    const finalPhone = confirmedPhone || user?.phone || phone
    const o = await s.placeOrder({
      name: currentName,
      phone: finalPhone,
      type,
      note,
      coupon: cp?.coupon,
      couponDiscount,
      usePoints: usePts,
      paymentMethod,
      deliveryFee: effectiveDeliveryFee,
      deliveryLocation,
      deliveryZone,
      address,
    })

    try {
      localStorage.setItem('kifaf.last_active_order_id', o.id)
      sessionStorage.setItem('last_active_order_id', o.id)
      const existing = JSON.parse(localStorage.getItem('kifaf.customer_order_ids') || '[]')
      if (!existing.includes(o.id)) {
        existing.unshift(o.id)
        localStorage.setItem('kifaf.customer_order_ids', JSON.stringify(existing.slice(0, 30)))
      }
    } catch {}

    setShowPaymentModal(false)
    setCartOpen(false)
    s.notify(o.hasSyncWarning
      ? `تم حفظ طلبك #${o.no}. بعض تحديثات المخزون والنقاط لم تكتمل، يرجى التواصل مع المقهى`
      : `تم استلام وتأكيد طلبك #${o.no} بنجاح!`)
    nav(`/order/${o.id}`)
  }

  return (
    <>
      <div className="overlay" onClick={() => setCartOpen(false)} />
      <aside ref={drawerRef} tabIndex={-1} className="drawer" role="dialog" aria-modal="true" aria-label="سلة الطلب">
        <header>
          <h3>سلة الطلب</h3>
          <button onClick={() => setCartOpen(false)} aria-label="إغلاق">{I.x}</button>
        </header>

        {cartLines.length === 0 ? (
          <div className="body">
            <div className="empty">سلتك فارغة ☕<br />ابدأ بإضافة مشروبك المفضل</div>
          </div>
        ) : (
          <div style={{ display: 'contents' }}>
            <div className="body">
              {cartLines.map((l) => (
                <div className="line" key={l.id}>
                  <img src={l.p.img} alt="" />
                  <div className="nm">
                    {l.p.name}
                    <div style={{ color: 'var(--gold-2)', fontSize: 13 }}>{money(l.p.price * l.qty)}</div>
                  </div>
                  <div className="qty">
                    <button type="button" aria-label={`تقليل كمية ${l.p.name}`} onClick={() => setQty(l.id, l.qty - 1)}>−</button>
                    <span style={{ minWidth: 18, textAlign: 'center' }}>{l.qty}</span>
                    <button type="button" aria-label={`زيادة كمية ${l.p.name}`} onClick={() => l.qty < l.p.stock && setQty(l.id, l.qty + 1)}>+</button>
                  </div>
                </div>
              ))}

              <div className="seg">
                {[['pickup', 'استلام من الفرع'], ['delivery', 'توصيل للموقع']].map(([k, v]) => (
                  <button
                    type="button"
                    key={k}
                    className={type === k ? 'on' : ''}
                    onClick={() => setType(k)}
                    aria-pressed={type === k}
                  >
                    {v}
                    {k === 'delivery' && (
                      <span className="delivery-option-fee">
                        {hasPickedLocation && typeof customDeliveryFee === 'number'
                          ? `+ ${formatAmount(customDeliveryFee)} ريال`
                          : 'يُحدد بالخريطة 📍'}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {type === 'pickup' && (
                <div className="cart-pickup-box" style={{ margin: '8px 0', padding: '12px 14px', borderRadius: 12, background: 'rgba(214,167,106,0.08)', border: '1px solid var(--gold-line)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13, color: 'var(--gold-2)' }}>
                      <span>☕</span>
                      <span>موقع استلام طلبك من الفرع</span>
                    </div>
                    <a
                      href={`https://maps.google.com/?q=${db.deliverySettings?.branchCoords?.lat || 16.9555},${db.deliverySettings?.branchCoords?.lng || 42.5445}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-ghost btn-xs"
                      style={{ padding: '2px 8px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
                    >
                      🗺️ فتح بالخريطة ↗
                    </a>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--cream)', fontWeight: 600 }}>
                    {db.deliverySettings?.branchCoords?.name || 'كفاف — فرع جازان'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    تفضل بزيارة الفرع لاستلام طلبك طازجاً فور اكتمال التحضير.
                  </div>
                </div>
              )}

              {type === 'delivery' && (
                <div className="cart-delivery-box" style={{ margin: '8px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--cream)' }}>
                    <span>📍 موقع وعنوان التوصيل:</span>
                  </label>
                  <input
                    type="text"
                    placeholder="العنوان التفصيلي (الحي، الشارع، رقم الشقة أو الفيلا...)"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />

                  <DeliveryMap
                    mode="picker"
                    zones={db.deliveryZones}
                    branchCoords={db.deliverySettings?.branchCoords}
                    deliverySettings={db.deliverySettings}
                    initialLocation={deliveryLocation}
                    onLocationChange={handleLocationChange}
                    height={210}
                  />
                </div>
              )}

              <textarea
                rows="2"
                aria-label="ملاحظات الطلب"
                placeholder="ملاحظات للباريستا (سكر خفيف، حليب شوفان، ثلج إضافي...)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />

              <div className="coupon-entry" style={{ display: 'flex', gap: 8 }}>
                <input aria-label="كوبون خصم" placeholder="كوبون خصم" value={code} onChange={(e) => setCode(e.target.value)} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={checkCoupon}>تطبيق</button>
              </div>

              {msg && <div className="err">{msg}</div>}
              {cp && <div className="ok">تم تطبيق الكوبون: -{money(cp.discount)}</div>}

              {blocks > 0 && (
                <label style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'var(--gold-2)', cursor: 'pointer', padding: '6px 0' }}>
                  <input type="checkbox" style={{ width: 18 }} checked={usePts} onChange={(e) => setUsePts(e.target.checked)} />
                  استبدال النقاط ({userPoints} نقطة متاحة)
                </label>
              )}

              {!user && (
                <button type="button" className="guest-login-notice" onClick={() => setShowAuthModal(true)}>
                  <span style={{ fontSize: 16 }}>✨</span>
                  <span className="guest-login-copy">
                    <strong>سجّل لتكسب 20 نقطة وتتبع طلبك مباشرة</strong>
                    <span>انقر هنا لتسجيل الدخول السريع</span>
                  </span>
                </button>
              )}
            </div>

            <footer>
              <div className="sum"><span>المجموع</span><span>{money(cartSubtotal)}</span></div>
              {couponDiscount > 0 && <div className="sum"><span>الكوبون</span><span>-{money(couponDiscount)}</span></div>}
              {ptsDisc > 0 && <div className="sum"><span>النقاط</span><span>-{money(ptsDisc)}</span></div>}
              {type === 'delivery' && (
                <div className="sum">
                  <span>رسوم التوصيل</span>
                  <span>
                    {!hasPickedLocation ? (
                      <span style={{ color: 'var(--amber)', fontSize: 13, fontWeight: 600 }}>يُحدد بعد اختيار موقعك 📍</span>
                    ) : isDeliveryCovered ? (
                      money(effectiveDeliveryFee)
                    ) : (
                      <span style={{ color: '#ef4444', fontSize: 13, fontWeight: 600 }}>الموقع غير مدعوم للتوصيل ⚠️</span>
                    )}
                  </span>
                </div>
              )}
              <div className="sum total"><span>الإجمالي النهائي</span><span>{money(total)}</span></div>

              <button
                className={`btn btn-gold btn-checkout ${type === 'delivery' && (!hasPickedLocation || !isDeliveryCovered) ? 'btn-disabled' : ''}`}
                type="button"
                onClick={handleProceed}
                disabled={type === 'delivery' && (!hasPickedLocation || !isDeliveryCovered)}
                style={{ width: '100%', minHeight: 48, fontSize: 16, justifyContent: 'center' }}
              >
                {type === 'delivery' && !hasPickedLocation ? (
                  '📍 حدد موقع التوصيل على الخريطة أولاً'
                ) : type === 'delivery' && !isDeliveryCovered ? (
                  '⚠️ الموقع غير مدعوم للتوصيل • اختر الاستلام من الفرع'
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
                    {I.card}
                    <span>الانتقال للدفع • </span>
                    {money(total)}
                  </span>
                )}
              </button>
            </footer>
          </div>
        )}
      </aside>

      {/* نافذة تسجيل الدخول الذكية */}
      {showAuthModal && (
        <CheckoutAuthModal
          onClose={() => setShowAuthModal(false)}
          onSuccess={() => {
            setShowAuthModal(false)
            setShowPaymentModal(true)
          }}
        />
      )}

      {/* نافذة بوابة الدفع */}
      {showPaymentModal && (
        <PaymentModal
          total={total}
          customerName={user?.name || name}
          customerPhone={user?.phone || phone}
          type={type}
          onClose={() => setShowPaymentModal(false)}
          onConfirm={handleCompleteOrder}
        />
      )}
    </>
  )
}

export function Logo() {
  return (
    <Link to="/" className="brand-header-center">
      <div className="brand-logo-group">
        <img src="/logo.svg" alt="كفاف" className="brand-svg-logo" />
        <span className="brand-tagline" dir="ltr">✧ mini cafe ✧</span>
      </div>
    </Link>
  )
}

export function FloralBackground() {
  return (
    <div className="floral-bg" aria-hidden="true">
      <div className="flower-petal f-bottom-left" />
    </div>
  )
}

/* ---------------- شريط تتبع الطلب النشط العائم أسفل الشاشة (Hungerstation Style) ---------------- */
function FloatingActiveOrderBar({ orders, order: singleOrder }) {
  const orderList = Array.isArray(orders) && orders.length > 0 ? orders : (singleOrder ? [singleOrder] : [])
  const [selectedOrderId, setSelectedOrderId] = useState(null)

  const order = orderList.find((item) => item.id === selectedOrderId) || orderList[0]
  if (!order) return null

  const isDelivery = order.type === 'delivery'
  const hasMultiple = orderList.length > 1

  const steps = [
    { key: 'جديد', label: 'تم الاستلام', icon: I.clock },
    { key: 'قيد التحضير', label: 'جاري التحضير', icon: I.cup },
    {
      key: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام',
      label: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام',
      icon: isDelivery ? I.truck : I.sparkles,
    },
    { key: 'مكتمل', label: 'تم التسليم', icon: I.check },
  ]

  let activeIdx = 0
  if (order.status === 'قيد التحضير') activeIdx = 1
  else if (order.status === 'جاهز للاستلام' || order.status === 'خرج للتوصيل' || order.status === 'جاهز') activeIdx = 2
  else if (order.status === 'مكتمل') activeIdx = 3

  const percent = Math.round((activeIdx / (steps.length - 1)) * 100)

  return (
    <aside
      className="floating-active-order-bar"
      aria-label="متابعة طلباتك القائمة"
    >
      <div className="floating-order-content">
        {/* أزرار التبديل إذا كان للعميل أكثر من طلب نشط في نفس الوقت */}
        {hasMultiple && (
          <div
            className="floating-multi-orders-nav"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              marginBottom: 8,
              borderBottom: '1px solid rgba(214,167,106,0.18)',
              paddingBottom: 6,
              overflowX: 'auto',
            }}
          >
            <span style={{ fontSize: 12, color: 'var(--gold-2)', fontWeight: 700, whiteSpace: 'nowrap' }}>
              🔔 لديك {orderList.length} طلبات نشطة:
            </span>
            {orderList.map((o) => {
              const isSelected = o.id === order.id
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setSelectedOrderId(o.id)}
                  aria-pressed={isSelected}
                  aria-label={`عرض حالة الطلب #${o.no}: ${o.status}`}
                  style={{
                    border: isSelected ? '1px solid var(--gold-2)' : '1px solid var(--line)',
                    background: isSelected ? 'rgba(214,167,106,0.22)' : 'var(--bg-2)',
                    color: isSelected ? 'var(--gold-2)' : 'var(--muted)',
                    borderRadius: 8,
                    padding: '2px 8px',
                    fontSize: 12,
                    fontWeight: isSelected ? 700 : 500,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <span>طلب #{o.no}</span>
                  <span style={{ fontSize: 12, opacity: 0.85 }}>({o.status})</span>
                </button>
              )
            })}
          </div>
        )}

        <Link to={`/order/${order.id}`} className="floating-order-link" aria-label={`تتبع طلبك #${order.no} - ${steps[activeIdx]?.label || order.status}`}>
          <div className="floating-order-header-row">
            <div className="floating-order-status-badge">
              <span className="live-dot" />
              <strong>طلبك النشط <bdi>#{order.no}</bdi></strong>
              <span className="floating-status-sep">•</span>
              <span className="floating-active-step-title">{steps[activeIdx]?.label || order.status}</span>
            </div>
            <div className="floating-order-cta">
              <span>عرض تفاصيل الطلب</span>
              <span className="floating-order-cta-arrow" aria-hidden="true">←</span>
            </div>
          </div>

          {/* شريط التقدم المرئي المصغر المطابق لشريط التتبع */}
          <div className="floating-order-stepper-track-wrap">
            <div className="floating-stepper-line-bg">
              <div className="floating-stepper-line-fill" style={{ width: `${percent}%` }} />
            </div>

            <div className="floating-order-nodes-row">
              {steps.map((s, idx) => {
                const isPassed = idx < activeIdx
                const isCurrent = idx === activeIdx
                return (
                  <div
                    key={s.key}
                    className={`floating-step-node ${isPassed ? 'passed' : ''} ${isCurrent ? 'current' : ''}`}
                  >
                    <div className="floating-node-circle">
                      {isPassed ? I.check : s.icon}
                    </div>
                    <span className="floating-node-name">{s.label}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </Link>
      </div>
    </aside>
  )
}

/* ---------------- نافذة إلزامية لتغيير كلمة المرور المؤقتة لحماية خصوصية العميل ---------------- */
function ForceChangePasswordModal({ user }) {
  const { updateCustomerPassword, logout } = useStore()
  const dialogRef = useOverlay()
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSave = (e) => {
    e.preventDefault()
    setErr('')
    const p = String(newPass || '').trim()
    const cp = String(confirmPass || '').trim()
    if (!p || p.length < 4) {
      setErr('كلمة المرور يجب أن لا تقل عن 4 خانات')
      return
    }
    if (p !== cp) {
      setErr('كلمتا المرور غير متطابقتين')
      return
    }
    setLoading(true)
    try {
      const errorMsg = updateCustomerPassword({
        customerId: user?.id,
        newPass: p,
        isForced: true,
      })
      if (errorMsg) {
        setErr(errorMsg)
      }
    } catch {
      setErr('حدث خطأ أثناء حفظ كلمة المرور')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="modal"
      style={{
        zIndex: 9999,
        background: 'rgba(0, 0, 0, 0.82)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      role="dialog"
      aria-modal="true"
    >
      <div ref={dialogRef} tabIndex={-1} className="box" aria-label="تعيين كلمة مرور جديدة" style={{ maxWidth: 440, width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 16 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>🔒</div>
          <h3 style={{ fontSize: 18, marginBottom: 8, color: 'var(--cream)' }}>
            تعيين كلمة مرور جديدة وخاصة بك
          </h3>
          <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, margin: 0 }}>
            أهلاً بك <strong>{user.name}</strong>! لقد دخلت باستخدام كلمة مرور مؤقتة للاستعادة.
            حفاظاً على سرية وخصوصية حسابك، يرجى تعيين كلمة مرور دائمة خاصة بك لا يعرفها أحد غيرك للمتابعة.
          </p>
        </div>

        <form onSubmit={handleSave} className="form">
          <div>
            <label>كلمة المرور الجديدة</label>
            <input
              type="password"
              required
              autoFocus
              placeholder="••••••••"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
            />
          </div>

          <div>
            <label>تأكيد كلمة المرور الجديدة</label>
            <input
              type="password"
              required
              placeholder="••••••••"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
            />
          </div>

          {err && (
            <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>
              {err}
            </div>
          )}

          <div className="actions" style={{ marginTop: 14 }}>
            <button
              className="btn btn-gold"
              type="submit"
              disabled={loading}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              {loading ? 'جاري الحفظ...' : 'حفظ كلمة المرور ومتابعة التصفح ✓'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={logout}
              style={{ width: '100%', justifyContent: 'center', fontSize: 13 }}
            >
              تسجيل الخروج
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}



/* ---------------- كرت الإشعار المنزلق التفاعلي الفاخر أعلى الشاشة ---------------- */
function InAppPushNotificationToast({ notif, onClose, onClick }) {
  if (!notif) return null
  return (
    <aside
      className="in-app-push-banner"
      onClick={() => {
        if (onClick) onClick(notif)
        onClose()
      }}
      role="alert"
    >
      <div className="in-app-push-icon">
        <img src="/img/v60.jpg" alt="كفاف" />
      </div>
      <div className="in-app-push-content">
        <div className="in-app-push-top">
          <strong>{notif.title}</strong>
          <span>الآن</span>
        </div>
        <p className="in-app-push-desc">{notif.body}</p>
      </div>
      <button
        type="button"
        className="in-app-push-close"
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
        aria-label="إغلاق"
      >
        ×
      </button>
    </aside>
  )
}

export default function Layout() {
  const { db, user, cartCount, cartOpen, setCartOpen, toast, notify } = useStore()
  const location = useLocation()
  const nav = useNavigate()
  const [inAppNotif, setInAppNotif] = useState(null)

  // الاستماع لحدث الإشعار الداخلي لعرض شريط التنبيه اللحظي أعلى الشاشة
  useEffect(() => {
    const handleNotifEvent = (e) => {
      setInAppNotif(e.detail)
      setTimeout(() => setInAppNotif(null), 6500)
    }

    window.addEventListener('kifaf:notification', handleNotifEvent)
    return () => {
      window.removeEventListener('kifaf:notification', handleNotifEvent)
    }
  }, [])

  // مراقبة فورية لتحديث حالة طلبات العميل وإرسال الإشعارات الصوتية والنظامية
  const prevCustomerOrdersRef = useRef({})
  const isInitialWatcherMount = useRef(true)

  useEffect(() => {
    const customerOrders = db.orders.filter((o) => {
      const isCustomerMatch = user && (o.customerId === user.id || o.phone === user.phone)
      const isRecentSession = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('last_active_order_id') === o.id
      const isLocalRecent = typeof localStorage !== 'undefined' && localStorage.getItem('kifaf.last_active_order_id') === o.id
      return isCustomerMatch || isRecentSession || isLocalRecent
    })

    if (isInitialWatcherMount.current) {
      isInitialWatcherMount.current = false
      const map = {}
      customerOrders.forEach((o) => { map[o.id] = o.status })
      prevCustomerOrdersRef.current = map
      return
    }

    customerOrders.forEach((o) => {
      const prevStatus = prevCustomerOrdersRef.current[o.id]
      if (prevStatus && prevStatus !== o.status) {
        // حالة الطلب تغيرت! إرسال إشعار للعميل
        const notifData = getOrderStatusNotification(o, o.status)
        if (notifData) {
          sendCustomerNotification(notifData)
          notify(`🔔 ${notifData.title} — ${notifData.body}`)
        }
      }
      prevCustomerOrdersRef.current[o.id] = o.status
    })
  }, [db.orders, user, notify])

  const isTrackingPage = location.pathname.startsWith('/order') || location.pathname.startsWith('/track')

  // استرجاع كافة الطلبات النشطة للعميل (لم تكتمل ولم تُلغَ)
  let savedLocalOrderIds = []
  try {
    savedLocalOrderIds = JSON.parse(localStorage.getItem('kifaf.customer_order_ids') || '[]')
  } catch {}

  const activeOrders = !isTrackingPage ? db.orders.filter((o) => {
    const isCustomerMatch = user && (o.customerId === user.id || o.phone === user.phone)
    const isRecentSession = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('last_active_order_id') === o.id
    const isLocalRecent = typeof localStorage !== 'undefined' && localStorage.getItem('kifaf.last_active_order_id') === o.id
    const isSavedLocal = savedLocalOrderIds.includes(o.id)
    return (isCustomerMatch || isRecentSession || isLocalRecent || isSavedLocal) && isActiveOrder(o)
  }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) : []

  return (
    <div className="site-wrapper">
      <FloralBackground />
      <header className="brand-banner-header">
        <div className="brand-banner-inner">
          {/* Right side: (empty or subtle spacer for perfect centering) */}
          <div className="banner-side-spacer">
            {user?.role === 'admin' && (
              <Link to="/admin" className="banner-admin-link">لوحة التحكم</Link>
            )}
          </div>

          {/* Center: Exact Logo */}
          <Logo />

        </div>
      </header>

      <main className="main-content"><Outlet /></main>

      <footer className="footer">
        <div className="container">
          <span>© {new Date().getFullYear()} {db.settings.name} — مقهى سحابي</span>
          <span>{db.settings.hours}</span>
        </div>
      </footer>

      {/* شريط تتبع الطلب النشط العائم أسفل الشاشة (يدعم طلبات متعددة) */}
      {activeOrders.length > 0 && !['/account', '/reserve'].includes(location.pathname) && !/^\/(order|track)\//.test(location.pathname) && <FloatingActiveOrderBar orders={activeOrders} />}

      <nav className="bottom-nav" aria-label="التنقل السفلي">
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>{I.home}الرئيسية</NavLink>
        <Link to="/account#orders" className={location.pathname === '/account' && location.hash === '#orders' ? 'active' : ''} aria-current={location.pathname === '/account' && location.hash === '#orders' ? 'page' : undefined}>{I.list}طلباتي</Link>
        <NavLink to="/account" className={({ isActive }) => (isActive && location.hash !== '#orders' ? 'active' : '')}>{I.user}{user ? 'حسابي' : 'تسجيل الدخول'}</NavLink>
        <button type="button" id="open-cart" className="bottom-cart-btn" onClick={() => setCartOpen(true)} aria-label={cartCount ? `السلة، ${cartCount} منتجات` : 'السلة'}>
          <span className="bottom-cart-icon" aria-hidden="true">
            {I.cart}
            {cartCount > 0 && <span className="bottom-cart-badge">{cartCount}</span>}
          </span>
          السلة
        </button>
        {user?.role === 'admin' && (
          <NavLink to="/admin" className={({ isActive }) => (isActive ? 'active' : '')}>
            <span style={{ fontSize: 18, lineHeight: 1 }} aria-hidden="true">⚙️</span>
            الإدارة
          </NavLink>
        )}
      </nav>
      {cartOpen && <CartDrawer />}
      {user?.needsPasswordChange && <ForceChangePasswordModal user={user} />}
      {toast && <div className="toast" key={toast.id} role="status">{toast.msg}</div>}


      {/* كرت الإشعار المنزلق التفاعلي الفاخر عند إرسال أي تنبيه */}
      {inAppNotif && (
        <InAppPushNotificationToast
          notif={inAppNotif}
          onClose={() => setInAppNotif(null)}
          onClick={(n) => {
            if (n.url && n.url !== '/') nav(n.url)
          }}
        />
      )}
    </div>
  )
}
