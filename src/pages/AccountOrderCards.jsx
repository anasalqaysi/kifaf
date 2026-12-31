import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore, money } from '../store.jsx'
import { I } from '../components/icons.jsx'
import { DEFAULT_BRANCH_COORDS, formatPickupLocationName } from '../utils/deliveryZones.js'
import { formatPreorderTime } from '../utils/preorder.js'
import {
  getPaymentMethodLabel,
  isManualCoordinationPayment,
  buildCustomerPaymentWhatsAppUrl,
} from '../utils/paymentMethods.js'



export function CustomerOrderCard({ o, whatsappNumber }) {
  const { db, user, cancelMyOrder } = useStore()
  const [cancelling, setCancelling] = useState(false)
  const branchCoords = db.deliverySettings?.branchCoords || DEFAULT_BRANCH_COORDS
  const isDelivery = o.type === 'delivery'
  const isCancelled = o.status === 'ملغي'
  const isCompleted = o.status === 'مكتمل'
  const canCancel = Boolean(user && o.status === 'جديد')

  const handleCancel = async () => {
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

  const steps = [
    { key: 'جديد', label: 'تم الاستلام', icon: I.clock },
    { key: 'قيد التحضير', label: 'جاري التحضير', icon: I.cup },
    { key: isDelivery ?'خرج للتوصيل' : 'جاهز للاستلام', label: isDelivery ?'خرج للتوصيل' : 'جاهز للاستلام', icon: isDelivery ? I.truck : I.bag },
    { key: 'مكتمل', label: 'تم التسليم', icon: I.check },
  ]

  let stepIdx = 0
  if (o.status === 'قيد التحضير') stepIdx = 1
  else if (o.status === 'جاهز للاستلام' || o.status === 'خرج للتوصيل' || o.status === 'جاهز') stepIdx = 2
  else if (o.status === 'مكتمل') stepIdx = 3

  const dateStr = o.createdAt
    ? new Date(o.createdAt).toLocaleDateString('ar-SA-u-nu-latn', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''

  const waText = encodeURIComponent(`مرحباً كفاف، أستفسر عن حالة طلبي #${o.no}`)

  return (
    <li
      className="customer-order-card"
      key={o.id}
      style={{
        background: 'var(--card, #fff)',
        border: '1.5px solid var(--line, #e2d7cd)',
        borderRadius: 16,
        padding: '18px 20px',
        marginBottom: 16,
        boxShadow: '0 4px 14px rgba(0,0,0,0.04)',
        listStyle: 'none',
      }}
    >
      {/* رأس بطاقة الطلب */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--cream, #eadbc8)' }}>
              طلب <bdi>#{o.no}</bdi>
            </h3>
            <span
              style={{
                fontSize: 12,
                padding: '3px 8px',
                borderRadius: 999,
                background: isDelivery ? 'rgba(31,138,76,0.12)' : 'rgba(214,167,106,0.15)',
                color: isDelivery ? '#1f8a4c' : 'var(--gold-2, #d6a76a)',
                fontWeight: 600,
              }}
            >
              {isDelivery ?'توصيل للموقع' : 'استلام شخصي'}
            </span>
          </div>
          {dateStr && (
            <div style={{ fontSize: 12, color: 'var(--muted, #8e8076)', marginTop: 4 }}>
              {dateStr}
            </div>
          )}
          {o.scheduledFor && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                marginTop: 6,
                padding: '3px 9px',
                borderRadius: 999,
                background: 'rgba(180, 114, 15, 0.12)',
                color: '#8a5508',
                border: '1px solid rgba(180, 114, 15, 0.25)',
                fontSize: 11.5,
                fontWeight: 700,
              }}
            >
              طلب مسبق · {formatPreorderTime(o.scheduledFor)}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className={`pill s-${o.status?.split(' ')[0]}`} style={{ fontSize: 12 }}>
            {o.status}
          </span>
          <Link
            to={`/order/${o.id}`}
            className="btn btn-ghost btn-xs"
            style={{ padding: '5px 12px', fontSize: 12, borderRadius: 8 }}
          >
            تتبع مباشر ↗
          </Link>
        </div>
      </div>

      {/* شريط المسار والخطوات المباشر لكل طلب على حدة */}
      {!isCancelled ? (
        <div style={{ margin: '14px 0 18px', padding: '12px 14px', background: 'var(--bg-2, rgba(234,219,200,0.06))', borderRadius: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative', marginBottom: 6 }}>
            {/* خط الربط بين الخطوات */}
            <div
              style={{
                position: 'absolute',
                top: 14,
                left: '12%',
                right: '12%',
                height: 3,
                background: 'var(--line, #ddd)',
                zIndex: 0,
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: 14,
                right: '12%',
                width: `${(stepIdx / (steps.length - 1)) * 76}%`,
                height: 3,
                background: 'var(--gold-2, #d6a76a)',
                zIndex: 0,
                transition: 'width 0.4s ease',
              }}
            />

            {steps.map((st, i) => {
              const isPastOrCurrent = i <= stepIdx
              const isCurrent = i === stepIdx && !isCompleted
              return (
                <div
                  key={st.key}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 6,
                    zIndex: 1,
                    position: 'relative',
                    width: '24%',
                  }}
                >
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      background: isPastOrCurrent ? 'var(--brand-wine, #58101a)' : 'var(--bg-3, #fff)',
                      border: isPastOrCurrent ? '2px solid var(--gold-2, #d6a76a)' : '2px solid var(--line, #ccc)',
                      color: isPastOrCurrent ? 'var(--brand-cream, #eadbc8)' : 'var(--muted, #999)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 13,
                      boxShadow: isCurrent ? '0 0 0 4px rgba(214,167,106,0.25)' : 'none',
                    }}
                  >
                    {st.icon}
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: isCurrent ? 700 : isPastOrCurrent ? 600 : 400,
                      color: isCurrent ? 'var(--gold-2, #d6a76a)' : isPastOrCurrent ? 'var(--cream, #eadbc8)' : 'var(--muted, #888)',
                      textAlign: 'center',
                    }}
                  >
                    {st.label}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        <div style={{ margin: '12px 0 16px', padding: '10px 14px', background: 'rgba(239, 68, 68, 0.1)', borderRadius: 10, color: 'var(--red)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
          {I.alert}
          <span>تم إلغاء هذا الطلب. يمكنك طلب منتجات جديدة في أي وقت.</span>
        </div>
      )}

      {/* تفاصيل الأصناف والعنوان والمبلغ */}
      <div className="customer-order-details">
        <div>
          <div style={{ color: 'var(--muted, #8e8076)', fontSize: 12, marginBottom: 4 }}>الأصناف المطلوبة:</div>
          <div style={{ fontWeight: 500, color: 'var(--cream, #eadbc8)' }}>
            {Array.isArray(o.items) && o.items.length > 0
              ? o.items.map((i) => `${i.name} × ${i.qty}`).join('، ')
              : 'تفاصيل الأصناف'}
          </div>
          {o.address && isDelivery && (
            <div style={{ fontSize: 12, color: 'var(--muted, #8e8076)', marginTop: 4 }}>
              {o.address}
            </div>
          )}
          {isDelivery && (o.mapLink || o.deliveryLocation) && (
            <div style={{ marginTop: 4 }}>
              <a
                href={o.mapLink || `https://maps.google.com/?q=${o.deliveryLocation.lat},${o.deliveryLocation.lng}`}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 12, color: '#1f8a4c', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}
              >
                موقع التوصيل على Google Maps ↗
              </a>
            </div>
          )}
          {!isDelivery && (
            <div style={{ marginTop: 6, padding: '6px 10px', background: 'rgba(214,167,106,0.1)', borderRadius: 8, border: '1px solid rgba(214,167,106,0.25)' }}>
              <div style={{ fontSize: 12, color: 'var(--gold-2, #d6a76a)', fontWeight: 600 }}>
                استلام شخصي: {formatPickupLocationName(branchCoords.name)}
              </div>
              <a
                href={`https://maps.google.com/?q=${branchCoords.lat},${branchCoords.lng}`}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 12,
                  color: 'var(--cream, #eadbc8)',
                  marginTop: 4,
                  textDecoration: 'none',
                  background: 'rgba(214,167,106,0.2)',
                  padding: '3px 8px',
                  borderRadius: 6,
                  fontWeight: 600,
                }}
              >
                الاتجاهات لموقع الاستلام ↗
              </a>
            </div>
          )}
        </div>

        <div>
          <div style={{ color: 'var(--muted, #8e8076)', fontSize: 12, marginBottom: 4 }}>الإجمالي والدفع:</div>
          <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--gold-2, #d6a76a)' }}>
            {money(o.total)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted, #8e8076)', marginTop: 2 }}>
            {getPaymentMethodLabel(o.paymentMethod, o.type)}
          </div>
        </div>

        <div className="customer-order-actions">
          {isManualCoordinationPayment(o.paymentMethod) && o.status === 'جديد' ? (
            <a
              href={buildCustomerPaymentWhatsAppUrl({ order: o, cafeWhatsapp: whatsappNumber })}
              target="_blank"
              rel="noreferrer"
              className="btn btn-wa btn-xs"
              style={{ padding: '6px 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              {I.wa} إتمام الدفع
            </a>
          ) : whatsappNumber && (
            <a
              href={`https://wa.me/${whatsappNumber}?text=${waText}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-xs"
              style={{ padding: '6px 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              مساعدة الباريستا
            </a>
          )}
          <Link
            to={`/order/${o.id}`}
            className="btn btn-gold btn-xs"
            style={{ padding: '6px 14px', fontSize: 12 }}
          >
            تتبع الطلب ↗
          </Link>
          {canCancel && (
            <button
              type="button"
              className="btn btn-danger btn-xs"
              disabled={cancelling}
              onClick={handleCancel}
              style={{ padding: '6px 12px', fontSize: 12 }}
            >
              {cancelling ? 'جارٍ الإلغاء...' : 'إلغاء الطلب'}
            </button>
          )}
        </div>
      </div>
    </li>
  )
}

export function ArchivedOrder({ order }) {
  const type = { pickup: 'استلام شخصي', delivery: 'توصيل' }[order.type] || 'استلام شخصي'
  const date = order.createdAt ? new Date(order.createdAt).toLocaleDateString('ar-SA-u-nu-latn', {
    year: 'numeric', month: 'short', day: 'numeric',
  }) : ''
  const payment = getPaymentMethodLabel(order.paymentMethod, order.type)

  return (
    <li className="archived-order">
      <details>
        <summary>
          <span className="archive-order-identity">
            <strong>طلب <bdi>#{order.no}</bdi></strong>
            <span>{date}{date && type ? ' · ' : ''}{type}</span>
          </span>
          <span className={`pill s-${order.status?.split(' ')[0]}`}>{order.status}</span>
          <strong className="archive-order-total">{money(order.total)}</strong>
          <span className="archive-order-toggle"><span className="archive-show-label">التفاصيل</span><span className="archive-hide-label">إغلاق</span><span className="archive-chevron" aria-hidden="true">⌄</span></span>
        </summary>
        <div className="archive-order-details">
          <div className="archive-order-items">
            <h4>الأصناف</h4>
            {order.items?.length ? (
              <ul>{order.items.map((item, index) => <li key={`${item.id || item.name}-${index}`}><span>{item.name}</span><bdi>× {item.qty}</bdi></li>)}</ul>
            ) : <p>لا توجد تفاصيل أصناف مسجلة</p>}
          </div>
          <dl>
            <div><dt>طريقة الدفع</dt><dd>{payment}</dd></div>
            {order.createdAt && <div><dt>وقت الطلب</dt><dd>{new Date(order.createdAt).toLocaleTimeString('ar-SA-u-nu-latn', { hour: '2-digit', minute: '2-digit' })}</dd></div>}
            {order.address && order.type === 'delivery' && <div><dt>عنوان التوصيل</dt><dd>{order.address}</dd></div>}
            {order.note && <div><dt>ملاحظات الطلب</dt><dd>{order.note}</dd></div>}
          </dl>
        </div>
      </details>
    </li>
  )
}
