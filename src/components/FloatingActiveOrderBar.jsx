import { useState } from 'react'
import { Link } from 'react-router-dom'
import { I } from './icons.jsx'

/* ---------------- شريط تتبع الطلب النشط العائم أسفل الشاشة (Hungerstation Style) ---------------- */
export function FloatingActiveOrderBar({ orders, order: singleOrder }) {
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
      icon: isDelivery ? I.truck : I.bag,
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
              لديك {orderList.length} طلبات نشطة:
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
