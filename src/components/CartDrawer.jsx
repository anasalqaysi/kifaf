import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore, money } from '../store.jsx'
import { I } from './icons.jsx'
import { calculateOrderTotal, formatAmount } from '../utils/pricing.js'
import { isValidSaudiPhone } from '../utils/phoneUtils.js'
import { DEFAULT_BRANCH_COORDS, formatPickupLocationName } from '../utils/deliveryZones.js'
import {
  getOrderMaxLeadHours,
  hasMixedPreorderAndInstant,
  formatLeadTimeLabel,
  validatePreorderTime,
  buildPreorderDayOptions,
  buildPreorderTimeSlots,
} from '../utils/preorder.js'
import { DeliveryMap } from './DeliveryMap.jsx'
import { useOverlay } from './useOverlay.js'
import PaymentModal from './Checkout.jsx'
import DirectCheckoutModal from './DirectCheckout.jsx'
import { CheckoutAuthModal } from './CheckoutAuthModal.jsx'

export function CartDrawer() {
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
  const [selectedDayKey, setSelectedDayKey] = useState('')
  const [scheduledFor, setScheduledFor] = useState('')
  const [showAuthModal, setShowAuthModal] = useState(false)
  const [showPaymentModal, setShowPaymentModal] = useState(false)
  const checkoutMode = db?.paymentSettings?.checkoutMode || 'direct'
  const ActiveCheckoutModal = checkoutMode === 'gateway' ? PaymentModal : DirectCheckoutModal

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
  const maxLeadHours = getOrderMaxLeadHours(cartLines)
  const isMixedCart = hasMixedPreorderAndInstant(cartLines)
  const preorderDays = maxLeadHours > 0 ? buildPreorderDayOptions(maxLeadHours) : []
  const activeDayKey = preorderDays.some((d) => d.key === selectedDayKey) ? selectedDayKey : (preorderDays[0]?.key || '')
  const preorderSlots = maxLeadHours > 0 ? buildPreorderTimeSlots(activeDayKey, maxLeadHours) : []
  const effectiveScheduledIso = maxLeadHours > 0
    ? (preorderSlots.some((slot) => slot.iso === scheduledFor) ? scheduledFor : (preorderSlots[0]?.iso || ''))
    : ''
  const activeCoupon =
    cp?.coupon && cartSubtotal >= (Number(cp.coupon.minOrder) || 0)
      ? cp.coupon
      : null
  const couponDiscount = activeCoupon
    ? Math.min(
        cartSubtotal,
        Math.max(
          0,
          activeCoupon.type === 'percent'
            ? (cartSubtotal * Math.min(100, Math.max(0, Number(activeCoupon.value) || 0))) / 100
            : Number(activeCoupon.value) || 0
        )
      )
    : 0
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

  const checkCoupon = async () => {
    const r = await s.validateCoupon(code, cartSubtotal)
    if (r.error) { setCp(null); setMsg(r.error) } else { setCp(r); setMsg('') }
  }

  // عند الضغط على الانتقال للدفع: التحقق من تحديد الموقع وتغطية التوصيل وتسجيل الدخول
  const handleProceed = () => {
    if (cartLines.length === 0) return
    if (type === 'delivery') {
      if (!hasPickedLocation) {
        s.notify('يرجى تحديد موقع التوصيل على الخريطة أولاً')
        return
      }
      if (!isDeliveryCovered) {
        s.notify('نعتذر، موقعك المحدد خارج نطاقات التوصيل المدعومة حالياً')
        return
      }
      if (address.trim().length < 5) {
        s.notify('يرجى كتابة عنوان التوصيل التفصيلي (الحي، الشارع، رقم المبنى — 5 أحرف على الأقل)')
        return
      }
    }
    if (maxLeadHours > 0) {
      const check = validatePreorderTime(effectiveScheduledIso, maxLeadHours)
      if (!check.valid) {
        s.notify(check.error)
        return
      }
    }
    if (!user) {
      setShowAuthModal(true)
    } else {
      setShowPaymentModal(true)
    }
  }

  // تأكيد الطلب؛ تنفيذ الدفع الإلكتروني يُضاف عند ربط مزود الدفع.
  const handleCompleteOrder = async ({ paymentMethod, confirmedPhone }) => {
    const currentName = user?.name || name || 'عميل كفاف'
    const finalPhone = confirmedPhone || user?.phone || phone
    if (user && !isValidSaudiPhone(user.phone || '') && isValidSaudiPhone(finalPhone) && typeof s.updateCustomerProfile === 'function') {
      const phoneErr = await s.updateCustomerProfile({ name: currentName, phone: finalPhone })
      if (phoneErr) throw new Error(phoneErr)
    }
    let scheduledIso = null
    if (maxLeadHours > 0) {
      const check = validatePreorderTime(effectiveScheduledIso, maxLeadHours)
      if (!check.valid) throw new Error(check.error)
      scheduledIso = check.iso
    }
    const o = await s.placeOrder({
      name: currentName,
      phone: finalPhone,
      type,
      note,
      coupon: activeCoupon,
      couponDiscount,
      usePoints: usePts,
      paymentMethod,
      deliveryFee: effectiveDeliveryFee,
      deliveryLocation,
      deliveryZone,
      address,
      scheduledFor: scheduledIso,
    })

    try {
      // حفظ معرفات الطلبات في جلسة النافذة فقط حتى لا تظهر لشخص آخر يستخدم نفس الجهاز لاحقاً
      sessionStorage.setItem('last_active_order_id', o.id)
      const parsed = JSON.parse(sessionStorage.getItem('kifaf.customer_order_ids') || '[]')
      const existing = Array.isArray(parsed) ? parsed : []
      if (!existing.includes(o.id)) {
        existing.unshift(o.id)
        sessionStorage.setItem('kifaf.customer_order_ids', JSON.stringify(existing.slice(0, 30)))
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
      <div className="overlay cart-overlay" onClick={() => setCartOpen(false)} />
      <aside ref={drawerRef} tabIndex={-1} className="drawer cart-floating-sheet" role="dialog" aria-modal="true" aria-label="سلة الطلب">
        <div className="cart-sheet-handle" aria-hidden="true" />
        <header>
          <h3>سلة الطلب</h3>
          <button type="button" className="cart-sheet-close" onClick={() => setCartOpen(false)} aria-label="إغلاق">{I.x}</button>
        </header>

        {cartLines.length === 0 ? (
          <div className="body cart-empty-body">
            <div className="cart-empty-state">
              <span className="cart-empty-ico" aria-hidden="true">{I.cart}</span>
              <strong>سلتك فارغة حالياً</strong>
              <p>اختر مشروبك أو حلاك المفضل من القائمة</p>
              <button type="button" className="btn cart-empty-btn" onClick={() => setCartOpen(false)}>
                تصفح القائمة
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="body">
              {cartLines.map((l) => {
                const lineImg = [...(l.selectedAddons || [])].reverse().find((a) => a.img)?.img || l.p.img
                return (
                <div className="line" key={l.key}>
                  <img src={lineImg} alt="" />
                  <div className="nm">
                    {l.p.name}
                    {l.selectedAddons?.length > 0 && (
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                        + {l.selectedAddons.map((a) => (a.price > 0 ? `${a.name} (+${formatAmount(a.price)})` : a.name)).join('، ')}
                      </div>
                    )}
                    <div style={{ color: 'var(--gold-2)', fontSize: 13 }}>{money(l.unitPrice * l.qty)}</div>
                  </div>
                  <div className="qty">
                    <button type="button" aria-label={`تقليل كمية ${l.p.name}`} onClick={() => setQty(l.key, l.qty - 1)}>−</button>
                    <span style={{ minWidth: 18, textAlign: 'center' }}>{l.qty}</span>
                    <button
                      type="button"
                      aria-label={`زيادة كمية ${l.p.name}`}
                      onClick={() => l.qty < s.getProductAvailability(l.p, l.selectedAddons).maxServings && setQty(l.key, l.qty + 1)}
                    >+</button>
                  </div>
                </div>
                )
              })}

              <div className="seg">
                {[['pickup', 'استلام شخصي'], ['delivery', 'توصيل للموقع']].map(([k, v]) => (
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
                          : 'يُحدد بالخريطة'}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {type === 'pickup' && (
                <div className="cart-pickup-box" style={{ margin: '8px 0', padding: '12px 14px', borderRadius: 12, background: 'rgba(214,167,106,0.08)', border: '1px solid var(--gold-line)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13, color: 'var(--gold-2)' }}>
                      {I.pin}
                      <span>موقع استلام طلبك</span>
                    </div>
                    <a
                      href={`https://maps.google.com/?q=${db.deliverySettings?.branchCoords?.lat || DEFAULT_BRANCH_COORDS.lat},${db.deliverySettings?.branchCoords?.lng || DEFAULT_BRANCH_COORDS.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-ghost btn-xs"
                      style={{ padding: '2px 8px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
                    >
                      فتح بالخريطة ↗
                    </a>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--cream)', fontWeight: 600 }}>
                    {formatPickupLocationName(db.deliverySettings?.branchCoords?.name)}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    تفضل لاستلام طلبك طازجاً فور اكتمال التحضير.
                  </div>
                </div>
              )}

              {type === 'delivery' && (
                <div className="cart-delivery-box" style={{ margin: '8px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--cream)' }}>
                    <span>موقع وعنوان التوصيل:</span>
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

              {maxLeadHours > 0 && (
                <div className="cart-preorder-box">
                  <div className="cart-preorder-head">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9.5" />
                      <polyline points="12 7 12 12 15.5 14" />
                    </svg>
                    <span>
                      موعد {type === 'delivery' ? 'التوصيل' : 'الاستلام'} المطلوب ({formatLeadTimeLabel(maxLeadHours)} على الأقل)
                    </span>
                  </div>

                  <div className="cart-preorder-strip" role="radiogroup" aria-label="اختر اليوم">
                    {preorderDays.map((day) => {
                      const active = day.key === activeDayKey
                      return (
                        <button
                          key={day.key}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`cart-preorder-day${active ? ' on' : ''}`}
                          onClick={() => {
                            setSelectedDayKey(day.key)
                            const nextSlots = buildPreorderTimeSlots(day.key, maxLeadHours)
                            if (nextSlots[0]) setScheduledFor(nextSlots[0].iso)
                          }}
                        >
                          <strong>{day.label}</strong>
                          <span>{day.dateLabel}</span>
                        </button>
                      )
                    })}
                  </div>

                  <div className="cart-preorder-slots" role="radiogroup" aria-label="اختر الوقت">
                    {preorderSlots.map((slot) => {
                      const active = slot.iso === effectiveScheduledIso
                      return (
                        <button
                          key={slot.iso}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`cart-preorder-slot${active ? ' on' : ''}`}
                          onClick={() => setScheduledFor(slot.iso)}
                        >
                          {slot.label}
                        </button>
                      )
                    })}
                  </div>

                  {isMixedCart && (
                    <p className="cart-preorder-note">
                      سلتك تحتوي على صنف طلب مسبق. سيُسلَّم الطلب كاملاً في الموعد المحدد — أو يمكنك طلب القهوة في طلب مستقل للاستلام الفوري.
                    </p>
                  )}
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
              {activeCoupon && <div className="ok">تم تطبيق الكوبون ({activeCoupon.code}): -{money(couponDiscount)}</div>}
              {cp && !activeCoupon && (
                <div className="err">الحد الأدنى للكوبون {money(cp.coupon?.minOrder || 0)} — أضف منتجات لتفعيله</div>
              )}

              {blocks > 0 && (
                <label style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'var(--gold-2)', cursor: 'pointer', padding: '6px 0' }}>
                  <input type="checkbox" style={{ width: 18 }} checked={usePts} onChange={(e) => setUsePts(e.target.checked)} />
                  استبدال النقاط ({userPoints} نقطة متاحة)
                </label>
              )}

              {!user && (
                <button type="button" className="guest-login-notice" onClick={() => setShowAuthModal(true)}>
                  {I.user}
                  <span className="guest-login-copy">
                    <strong>سجّل لتكسب {db.settings?.welcomePoints ?? 20} نقطة وتتبع طلبك مباشرة</strong>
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
                      <span style={{ color: 'var(--amber)', fontSize: 13, fontWeight: 600 }}>يُحدد بعد اختيار موقعك</span>
                    ) : isDeliveryCovered ? (
                      money(effectiveDeliveryFee)
                    ) : (
                      <span style={{ color: '#ef4444', fontSize: 13, fontWeight: 600 }}>الموقع غير مدعوم للتوصيل</span>
                    )}
                  </span>
                </div>
              )}
              <div className="sum total"><span>الإجمالي النهائي (SAR)</span><span>{money(total)}</span></div>

              <button
                className={`btn btn-gold btn-checkout ${type === 'delivery' && (!hasPickedLocation || !isDeliveryCovered) ? 'btn-disabled' : ''}`}
                type="button"
                onClick={handleProceed}
                disabled={type === 'delivery' && (!hasPickedLocation || !isDeliveryCovered)}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                {type === 'delivery' && !hasPickedLocation ? (
                  'حدد موقع التوصيل على الخريطة أولاً'
                ) : type === 'delivery' && !isDeliveryCovered ? (
                  'الموقع غير مدعوم للتوصيل • اختر الاستلام الشخصي'
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
                    {checkoutMode === 'gateway' ? I.card : I.bag}
                    <span>{checkoutMode === 'gateway' ? 'الانتقال للدفع • ' : 'متابعة إتمام الطلب • '}</span>
                    {money(total)}
                  </span>
                )}
              </button>
            </footer>
          </>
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

      {/* نافذة إتمام الطلب (تتبدل بين واجهة التنسيق المباشر وواجهة بوابة الدفع المحفوظة حسب إعدادات الإدارة) */}
      {showPaymentModal && (
        <ActiveCheckoutModal
          total={total}
          subtotal={cartSubtotal}
          couponDiscount={couponDiscount}
          pointsDiscount={ptsDisc}
          deliveryFee={effectiveDeliveryFee}
          items={cartLines}
          address={address}
          branchName={formatPickupLocationName(db.deliverySettings?.branchCoords?.name)}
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
