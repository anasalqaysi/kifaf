import { useEffect, useState } from 'react'
import { money } from '../store.jsx'
import { I } from './icons.jsx'

export function CheckoutSummary({
  idPrefix,
  total,
  subtotal,
  couponDiscount,
  pointsDiscount,
  deliveryFee,
  items,
  delivery,
  address,
  branchName,
  summaryOpen,
  setSummaryOpen,
}) {
  const quantity = items.reduce((sum, item) => sum + item.qty, 0)

  return (
    <aside className="checkout-summary" aria-labelledby={`${idPrefix}-summary-title`}>
      <details open={summaryOpen} onToggle={(event) => setSummaryOpen(event.currentTarget.open)}>
        <summary className="checkout-summary-toggle">
          <div className="checkout-section-heading">
            <h3 id={`${idPrefix}-summary-title`}>ملخص طلبك</h3>
            <span>{quantity === 1 ? 'منتج واحد' : `${quantity} منتجات`}</span>
          </div>
          <strong className="checkout-summary-amount">{money(total)}</strong>
          <span className="checkout-summary-chevron" aria-hidden="true" />
        </summary>
        <ul className="checkout-items">
          {items.map((item) => {
            const { key, id, qty, p, selectedAddons = [], unitPrice } = item
            const itemImg = [...selectedAddons].reverse().find((a) => a.img)?.img || p.img
            const lineUnitPrice = unitPrice ?? p.price
            return (
              <li key={key || id}>
                <img src={itemImg} alt="" width="42" height="42" />
                <div>
                  <span>{p.name}</span>
                  {selectedAddons.length > 0 && (
                    <small>{selectedAddons.map((a) => a.name).join('، ')}</small>
                  )}
                  <small>الكمية: {qty}</small>
                </div>
                <strong>{money(lineUnitPrice * qty)}</strong>
              </li>
            )
          })}
        </ul>
        <dl className="checkout-totals">
          <div><dt>المنتجات</dt><dd>{money(subtotal)}</dd></div>
          {delivery && <div><dt>التوصيل</dt><dd>{money(deliveryFee)}</dd></div>}
          {couponDiscount > 0 && <div className="checkout-discount"><dt>خصم الكوبون</dt><dd>− {money(couponDiscount)}</dd></div>}
          {pointsDiscount > 0 && <div className="checkout-discount"><dt>خصم النقاط</dt><dd>− {money(pointsDiscount)}</dd></div>}
          <div className="checkout-grand-total"><dt>الإجمالي</dt><dd>{money(total)}</dd></div>
        </dl>
        <div className="checkout-fulfillment">
          {delivery ? I.truck : I.bag}
          <div>
            <strong>{delivery ? 'توصيل إلى موقعك' : 'استلام شخصي'}</strong>
            <span>{delivery ? address || 'الموقع المحدد في السلة' : branchName}</span>
          </div>
        </div>
      </details>
    </aside>
  )
}

export function CheckoutRecipient({
  idPrefix,
  title,
  phoneLabel,
  caption,
  customerName,
  phone,
  phoneDraft,
  setPhoneDraft,
  editingPhone,
  setEditingPhone,
  processing,
  error,
  setError,
  onSavePhone,
}) {
  return (
    <section className="checkout-recipient" aria-labelledby={`${idPrefix}-recipient-title`}>
      <h3 id={`${idPrefix}-recipient-title`}>{title}</h3>
      <div className="checkout-recipient-row">
        <div className="checkout-contact">
          <strong>{customerName}</strong>
          <span dir="ltr">{phone}</span>
        </div>
        <button
          className="checkout-edit"
          type="button"
          disabled={processing}
          onClick={() => {
            setPhoneDraft(phone)
            setEditingPhone(!editingPhone)
            setError('')
          }}
          aria-expanded={editingPhone}
          aria-controls={`${idPrefix}-phone-editor`}
        >
          {editingPhone ? 'إلغاء' : 'تعديل الرقم'}
        </button>
      </div>
      {editingPhone && (
        <div id={`${idPrefix}-phone-editor`} className="checkout-phone-editor">
          <label htmlFor={`${idPrefix}-phone`}>{phoneLabel}</label>
          <div>
            <input
              id={`${idPrefix}-phone`}
              name="tel"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              dir="ltr"
              value={phoneDraft}
              onChange={(event) => {
                setPhoneDraft(event.target.value)
                setError('')
              }}
              disabled={processing}
              aria-describedby={error ? `${idPrefix}-error` : undefined}
              autoFocus
            />
            <button className="checkout-edit" type="button" onClick={onSavePhone} disabled={processing}>
              حفظ
            </button>
          </div>
        </div>
      )}
      <p className="checkout-caption">{caption}</p>
    </section>
  )
}

export function useDesktopSummaryOpen() {
  const [summaryOpen, setSummaryOpen] = useState(() => window.matchMedia('(min-width: 741px)').matches)
  useEffect(() => {
    const screen = window.matchMedia('(min-width: 741px)')
    const update = (event) => setSummaryOpen(event.matches)
    screen.addEventListener('change', update)
    return () => screen.removeEventListener('change', update)
  }, [])
  return [summaryOpen, setSummaryOpen]
}
