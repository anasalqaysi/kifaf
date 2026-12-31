import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useStore, money } from '../store.jsx'
import { I } from '../components/icons.jsx'
import { DEFAULT_BRANCH_COORDS, formatPickupLocationName } from '../utils/deliveryZones.js'
import { formatPreorderTime } from '../utils/preorder.js'
import { isActiveOrder } from '../utils/orderStatus.js'
import {
  getPaymentMethodLabel,
  isManualCoordinationPayment,
  buildCustomerPaymentWhatsAppUrl,
  normalizeWhatsappNumber,
} from '../utils/paymentMethods.js'

/* ---------------- صفحة تتبع الطلب المباشرة (Live Order Tracking) ---------------- */
export function OrderTracking() {
  const { id } = useParams()
  const { db, user, cancelMyOrder } = useStore()
  const [cancelling, setCancelling] = useState(false)

  // البحث عن جميع طلبات هذا العميل لتمكينه من التبديل بينها ومتابعتها إذا كان لديه أكثر من طلب
  let savedLocalOrderIds = []
  try {
    savedLocalOrderIds = JSON.parse(sessionStorage.getItem('kifaf.customer_order_ids') || '[]')
    if (!Array.isArray(savedLocalOrderIds)) savedLocalOrderIds = []
  } catch {}

  const isUserOrder = (orderItem) => Boolean(
    user && (orderItem.customerId === user.id || (!orderItem.customerId && user.phone && orderItem.phone === user.phone))
  )

  const isOrderOwnedByCurrentSession = (orderItem) => Boolean(
    orderItem && (
      isUserOrder(orderItem) ||
      user?.role === 'admin' ||
      savedLocalOrderIds.includes(orderItem.id)
    )
  )

  const o = db.orders.find((x) => x.id === id || (String(x.no) === id && isOrderOwnedByCurrentSession(x)))

  const myOrders = db.orders.filter((x) => {
    if (isUserOrder(x)) return true
    if (savedLocalOrderIds.includes(x.id)) return true
    return false
  }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))

  const myActiveOrders = myOrders.filter(isActiveOrder)
  const branchCoords = db.deliverySettings?.branchCoords || DEFAULT_BRANCH_COORDS

  const isOwner = isOrderOwnedByCurrentSession(o)
  const displayPhone = o?.phone
    ? (isOwner ? o.phone : '05********')
    : ''
  const displayAddress = isOwner
    ? (o?.address || 'موقع العميل المحدد على الخريطة')
    : (o?.deliveryZone?.name ? `نطاق: ${o.deliveryZone.name} (محمي للخصوصية)` : 'تم حجب العنوان لحماية الخصوصية')

  if (!o) {
    return (
      <div className="container kifaf-page-container" style={{ padding: '60px 0', textAlign: 'center' }}>
        <div className="panel" style={{ maxWidth: 480, margin: '0 auto', textAlign: 'center' }}>
          <h2>الطلب غير موجود</h2>
          <p style={{ color: 'var(--muted)', margin: '14px 0 24px' }}>تأكد من رقم الطلب أو تصفح طلباتك السابقة من حسابك</p>
          <div className="actions missing-order-actions">
            <Link to="/account" className="btn btn-gold">الذهاب إلى حسابي</Link>
            <Link to="/" className="btn btn-ghost">الصفحة الرئيسية</Link>
          </div>
        </div>
      </div>
    )
  }

  const isDelivery = o.type === 'delivery'
  const isCancelled = o.status === 'ملغي'
  const needsPaymentCoord = !isCancelled && isManualCoordinationPayment(o.paymentMethod) && o.status === 'جديد'

  const steps = [
    {
      key: 'جديد',
      label: 'تم استلام الطلب',
      desc: needsPaymentCoord
        ? 'استلمنا طلبك — بانتظار تنسيق الدفع عبر واتساب لبدء التحضير'
        : 'استلمنا طلبك وبانتظار بدء التجهيز',
      icon: I.clock,
    },
    { key: 'قيد التحضير', label: 'جاري التحضير', desc: 'الباريستا يجهز مشروباتك وحلاك بعناية', icon: I.cup },
    {
      key: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام',
      label: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام',
      desc: isDelivery ?'كابتن التوصيل في طريقه إليك الآن' : 'طلبك جاهز ولذيذ، تفضل باستلامه',
      icon: isDelivery ? I.truck : I.bag,
    },
    { key: 'مكتمل', label: 'تم التسليم', desc: 'بالعافية عليك! تم إكمال الطلب بنجاح', icon: I.check },
  ]

  let activeIdx = 0
  if (o.status === 'قيد التحضير') activeIdx = 1
  else if (o.status === 'جاهز للاستلام' || o.status === 'خرج للتوصيل' || o.status === 'جاهز') activeIdx = 2
  else if (o.status === 'مكتمل') activeIdx = 3

  const progressPercent = isCancelled ? 0 : Math.round((activeIdx / (steps.length - 1)) * 100)

  const typeLabels = {
    pickup: 'استلام شخصي',
    delivery: 'توصيل للموقع',
  }

  const cafeWaPhone = normalizeWhatsappNumber(db.settings?.whatsapp, '966559457945')
  const waSupportText = encodeURIComponent(`مرحباً كفاف، استفسر بخصوص طلبي #${o.no}`)
  const customerPaymentWaUrl = buildCustomerPaymentWhatsAppUrl({
    order: o,
    cafeWhatsapp: cafeWaPhone,
  })
  const canCancel = Boolean(user && isOwner && o.status === 'جديد')

  const handleCancelOrder = async () => {
    if (!canCancel || cancelling) return
    const confirmed = window.confirm(
      `هل أنت متأكد من إلغاء الطلب #${o.no}؟${isManualCoordinationPayment(o.paymentMethod) ? '\nإذا كنت قد حوّلت المبلغ، تواصل معنا عبر واتساب لاسترجاعه.' : ''}`
    )
    if (!confirmed) return
    setCancelling(true)
    try {
      await cancelMyOrder(o.id)
    } finally {
      setCancelling(false)
    }
  }

  return (
    <div className="container kifaf-page-container order-track-page">
      {/* شريط التبديل بين طلبات العميل إذا كان لديه أكثر من طلب نشط */}
      {myActiveOrders.length > 0 && (myActiveOrders.length > 1 || !isActiveOrder(o)) && (
        <div className="multi-order-switcher-box">
          <div className="multi-order-switcher-header">
            <div className="multi-order-switcher-title">
              <span className="live-dot" />
              <strong>
                طلباتك القائمة ({myActiveOrders.length})
              </strong>
            </div>
            <Link to="/account#orders" className="multi-order-view-all">
              عرض جميع الطلبات في حسابي ←
            </Link>
          </div>
          <div className="multi-order-tabs-scroll">
            {myActiveOrders.map((ao) => {
              const isSelected = ao.id === o.id
              return (
                <Link
                  key={ao.id}
                  to={`/order/${ao.id}`}
                  className={`multi-order-tab ${isSelected ? 'active' : ''}`}
                >
                  <span className="tab-order-num">طلب #{ao.no}</span>
                  <span className={`pill s-${ao.status?.split(' ')[0]} tab-order-status`}>
                    {ao.status}
                  </span>
                  {isSelected && <span className="tab-active-indicator">المعروض حالياً</span>}
                </Link>
              )
            })}
          </div>
        </div>
      )}

      {/* رأس صفحة التتبع */}
      <div className="order-track-header">
        <div className="order-track-title-wrap">
          <div className="eyebrow">متابعة مسار الطلب</div>
          <h1>طلب رقم <bdi>#{o.no}</bdi></h1>
          <p className="order-track-time">
            تم الطلب في {new Date(o.createdAt).toLocaleTimeString('ar-SA-u-nu-latn', { hour: '2-digit', minute: '2-digit' })}
            {' • '}
            {typeLabels[o.type] || o.type}
          </p>
          {o.scheduledFor && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                marginTop: 8,
                padding: '5px 12px',
                borderRadius: 999,
                background: 'rgba(180, 114, 15, 0.12)',
                color: '#8a5508',
                border: '1px solid rgba(180, 114, 15, 0.28)',
                fontSize: 12.5,
                fontWeight: 700,
              }}
            >
              <span>طلب مسبق · موعد التسليم:</span>
              <span>{formatPreorderTime(o.scheduledFor)}</span>
            </div>
          )}
        </div>
        <div className="order-live-badge-wrap">
          {!isCancelled ? (
            <div className="live-pulse-badge">
              <span className="live-dot" />
              <span>متابعة حية ومباشرة</span>
            </div>
          ) : (
            <span className="pill s-ملغي">تم إلغاء الطلب</span>
          )}
        </div>
      </div>

      {/* شريط تقدم مراحل الطلب المباشر */}
      <div className="order-stepper-card">
        {isCancelled ? (
          <div className="order-cancelled-notice">
            {I.alert}
            <div>
              <h3>تم إلغاء هذا الطلب</h3>
              <p>
                {o.paymentMethod === 'cash'
                  ? 'إذا كان لديك أي استفسار يمكنك التواصل مع إدارة المقهى عبر الواتساب.'
                  : 'إذا كنت قد أتممت التحويل أو الدفع، يرجى التواصل معنا عبر الواتساب لاسترجاع المبلغ.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="order-stepper-inner">
            <div className="stepper-track-bar">
              <div className="stepper-track-fill" style={{ width: `${progressPercent}%` }} />
            </div>

            <div className="stepper-nodes">
              {steps.map((s, idx) => {
                const isPassed = idx < activeIdx
                const isCurrent = idx === activeIdx
                return (
                  <div
                    key={s.key}
                    className={`stepper-node ${isPassed ? 'passed' : ''} ${isCurrent ? 'current' : ''}`}
                  >
                    <div className="stepper-node-circle">
                      {isPassed ? I.check : s.icon}
                    </div>
                    <div className="stepper-node-label">{s.label}</div>
                    <div className="stepper-node-desc">{s.desc}</div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* بطاقة تنسيق الدفع عبر واتساب للطلبات التي تنتظر الحساب البنكي أو رابط الدفع */}
      {needsPaymentCoord && (
        <div
          className="panel"
          style={{
            marginBottom: 20,
            padding: '18px 20px',
            borderRadius: 16,
            border: '1px solid rgba(37, 211, 102, 0.38)',
            background: 'linear-gradient(135deg, rgba(37, 211, 102, 0.11), rgba(214, 167, 106, 0.08))',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ flex: '1 1 280px', minWidth: 0 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#4ade80', marginBottom: 4 }}>
              {I.wa}
              <span>خطوة تأكيد السداد</span>
            </div>
            <h3 style={{ fontSize: 17, margin: '0 0 6px', color: 'var(--cream)' }}>
              تواصل معنا عبر واتساب لاستلام الحساب البنكي أو رابط الدفع
            </h3>
            <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: 0, lineHeight: 1.65 }}>
              وصل طلبك الآن إلى كاشير كفاف! سيتواصل معك فريقنا على جوالك لإرسال بيانات التحويل أو رابط الدفع، أو يمكنك مراسلتنا مباشرة الآن لتسريع بدء التحضير.
            </p>
          </div>
          <a
            href={customerPaymentWaUrl}
            target="_blank"
            rel="noreferrer"
            className="btn btn-wa"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '12px 20px',
              fontWeight: 700,
              fontSize: 14,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            {I.wa}
            <span>مراسلة المقهى لإتمام الدفع</span>
          </a>
        </div>
      )}

      {/* بطاقة موقع استلام الفرع (إذا كان استلام) أو موقع التوصيل المحدد (إذا كان توصيل) */}
      {!isCancelled && (
        o.type === 'pickup' ? (
          <div className="order-location-showcase-card pickup">
            <div className="location-showcase-header">
              <div className="location-showcase-icon">{I.pin}</div>
              <div>
                <h3>موقع استلام طلبك</h3>
                <p>تفضل بزيارتنا لاستلام طلبك عندما تصبح الحالة «جاهز للاستلام» </p>
              </div>
            </div>

            <div className="location-showcase-body">
              <div className="location-info-row">
                <span className="info-label">موقع الاستلام:</span>
                <strong className="info-value">{formatPickupLocationName(branchCoords.name)}</strong>
              </div>
              <div className="location-info-row">
                <span className="info-label">ساعات العمل:</span>
                <span className="info-value opening-hours">{db.settings?.hours || 'يومياً 6:00 ص - 2:00 ص'}</span>
              </div>
              {db.settings?.phone && (
                <div className="location-info-row">
                  <span className="info-label">رقم التواصل:</span>
                  <span className="info-value" dir="ltr">{db.settings.phone}</span>
                </div>
              )}
            </div>

            <div className="location-showcase-footer">
              <a
                href={`https://maps.google.com/?q=${branchCoords.lat},${branchCoords.lng}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-gold"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}
              >
                {I.map}
                <span>الاتجاهات لموقع الاستلام</span>
                <span>↗</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="order-location-showcase-card delivery">
            <div className="location-showcase-header">
              <div className="location-showcase-icon">{I.truck}</div>
              <div>
                <h3>موقع توصيل الطلب</h3>
                <p>عنوان التوصيل المحدد لكابتن كفاف</p>
              </div>
            </div>

            <div className="location-showcase-body">
              <div className="location-info-row">
                <span className="info-label">العنوان:</span>
                <strong className="info-value">{displayAddress}</strong>
              </div>
            </div>

            {isOwner && (
              <div className="location-showcase-footer">
                <a
                  href={o.mapLink || (o.deliveryLocation ? `https://maps.google.com/?q=${o.deliveryLocation.lat},${o.deliveryLocation.lng}` : `https://maps.google.com/?q=16.9555,42.5445`)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-ghost"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}
                >
                  {I.map}
                  <span>عرض موقع التوصيل في Google Maps</span>
                  <span>↗</span>
                </a>
              </div>
            )}
          </div>
        )
      )}

      {/* تفاصيل الطلب والفاتورة */}
      <div className="order-track-grid">
        {/* قائمة الأصناف المطلوبة */}
        <div className="panel order-items-panel">
          <h3>أصناف الطلب ({o.items.reduce((acc, i) => acc + i.qty, 0)})</h3>
          <div className="order-items-list">
            {o.items.map((i, idx) => (
              <div className="order-item-row" key={idx}>
                {i.img && <img src={i.img} alt={i.name} className="order-item-thumb" />}
                <div className="order-item-info">
                  <strong>{i.name}</strong>
                  {i.addons?.length > 0 && (
                    <span style={{ fontSize: 12, color: 'var(--muted)', display: 'block' }}>
                      إضافات: {i.addons.map((a) => a.name).join('، ')}
                    </span>
                  )}
                  <span className="order-item-qty">{i.qty} × {money(i.price)}</span>
                </div>
                <div className="order-item-sum">{money(i.price * i.qty)}</div>
              </div>
            ))}
          </div>
          {isOwner && o.note && (
            <div className="order-note-box">
              <strong>ملاحظاتك للباريستا:</strong>
              <p>{o.note}</p>
            </div>
          )}
        </div>

        {/* ملخص الدفع والنقاط */}
        <div className="panel order-summary-panel">
          <h3>ملخص الفاتورة</h3>
          <div className="order-summary-rows">
            <div className="sum"><span>المجموع الفرعي</span><span>{money(o.subtotal)}</span></div>
            {o.discount > 0 && <div className="sum discount"><span>خصم الكوبون</span><span>-{money(o.discount)}</span></div>}
            {o.pointsDiscount > 0 && <div className="sum discount"><span>خصم النقاط ({o.pointsUsed} نقطة)</span><span>-{money(o.pointsDiscount)}</span></div>}
            {o.deliveryFee > 0 && <div className="sum"><span>رسوم التوصيل</span><span>{money(o.deliveryFee)}</span></div>}
            <div className="sum total">
              <span>{needsPaymentCoord || (o.paymentMethod === 'cash' && o.status !== 'مكتمل') ? 'الإجمالي المستحق' : 'إجمالي الطلب'}</span>
              <span>{money(o.total)}</span>
            </div>
          </div>

          <div className="order-meta-badges">
            <div className="meta-badge">
              <span className="meta-badge-title">طريقة الدفع:</span>
              <strong>{getPaymentMethodLabel(o.paymentMethod, o.type)}</strong>
            </div>
            <div className="meta-badge">
              <span className="meta-badge-title">المستلم:</span>
              <strong>{isOwner ? o.name : o.name?.split(' ')[0]} ({displayPhone})</strong>
            </div>
          </div>

          {/* بطاقة مكافأة النقاط */}
          {!isCancelled && o.pointsEarned > 0 && (
            <div className="points-reward-card">
              <div className="points-reward-icon">{I.gift}</div>
              <div>
                <strong>+ {o.pointsEarned} نقطة ولاء مكتسبة</strong>
                <p>
                  {o.pointsCredited || o.status === 'مكتمل'
                    ? 'تمت إضافتها لرصيدك بنجاح'
                    : 'تُضاف لرصيدك تلقائياً فور إكمال وتسليم الطلب'}
                </p>
              </div>
            </div>
          )}

          {/* أزرار الإجراءات السريعة */}
          <div className="order-actions-row">
            <a
              href={`https://wa.me/${cafeWaPhone}?text=${waSupportText}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-wa btn-sm"
              style={{ flex: 1, justifyContent: 'center' }}
            >
              {I.wa} مساعدة بشأن الطلب
            </a>
            <Link to="/account" className="btn btn-ghost btn-sm" style={{ flex: 1, justifyContent: 'center' }}>
              طلباتي وحسابي
            </Link>
          </div>
          {canCancel && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={cancelling}
              onClick={handleCancelOrder}
              style={{ width: '100%', justifyContent: 'center', marginTop: 10 }}
            >
              {cancelling ? 'جارٍ إلغاء الطلب...' : 'إلغاء الطلب (قبل بدء التحضير)'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
