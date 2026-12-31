import { useEffect, useRef, useState } from 'react'
import { money } from '../store.jsx'
import { formatSaudiPhone, isValidSaudiPhone } from '../utils/phoneUtils.js'
import { authorizeGatewayPayment } from '../utils/paymentMethods.js'
import { I } from './icons.jsx'
import { useOverlay } from './useOverlay.js'
import '../styles/checkout.css'

export default function Checkout({ total, subtotal, couponDiscount, pointsDiscount, deliveryFee, items, customerName, customerPhone, type, address, branchName, onConfirm, onClose }) {
  const [method, setMethod] = useState('whatsapp_pay')
  const [phone, setPhone] = useState(customerPhone)
  const [phoneDraft, setPhoneDraft] = useState(customerPhone)
  const [editingPhone, setEditingPhone] = useState(false)
  const [summaryOpen, setSummaryOpen] = useState(() => window.matchMedia('(min-width: 741px)').matches)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')
  const submitting = useRef(false)
  const dialogRef = useOverlay(() => { if (!submitting.current) onClose() })
  const delivery = type === 'delivery'
  const quantity = items.reduce((sum, item) => sum + item.qty, 0)
  useEffect(() => {
    const screen = window.matchMedia('(min-width: 741px)')
    const update = (event) => setSummaryOpen(event.matches)
    screen.addEventListener('change', update)
    return () => screen.removeEventListener('change', update)
  }, [])

  const selectMethod = (nextMethod) => {
    setMethod(nextMethod)
  }

  const savePhone = () => {
    const normalized = formatSaudiPhone(editingPhone ? phoneDraft : phone)
    if (!isValidSaudiPhone(normalized)) {
      setError('أدخل رقم جوال صحيحًا يبدأ بـ 05 ويتكون من 10 أرقام.')
      return false
    }
    setPhone(normalized)
    setEditingPhone(false)
    setError('')
    return normalized
  }

  const confirm = async (event) => {
    event.preventDefault()
    if (submitting.current) return
    const confirmedPhone = savePhone()
    if (!confirmedPhone) return
    submitting.current = true
    setProcessing(true)
    try {
      const paymentAuth = await authorizeGatewayPayment({
        method,
        total,
        phone: confirmedPhone,
        customerName,
      })
      await onConfirm({
        paymentMethod: method,
        confirmedPhone,
        paymentTransactionId: paymentAuth.transactionId,
      })
    } catch (err) {
      setError(err.message || 'تعذر تأكيد الطلب. حاول مجددًا.')
    } finally {
      submitting.current = false
      setProcessing(false)
    }
  }

  return (
    <div className="modal payment-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-title" aria-busy={processing} onClick={() => { if (!submitting.current) onClose() }}>
      <form className="box payment-modal-box checkout" ref={dialogRef} tabIndex={-1} onSubmit={confirm} onClick={(event) => event.stopPropagation()} noValidate>
        <header className="checkout-header">
          <div>
            <span className="checkout-store">كفاف <span dir="ltr">home cafe</span></span>
            <h2 id="checkout-title">إتمام الطلب</h2>
          </div>
          <button className="checkout-close" type="button" disabled={processing} onClick={onClose} aria-label="العودة إلى السلة">{I.x}</button>
        </header>

        <div className="checkout-body">
          <aside className="checkout-summary" aria-labelledby="checkout-summary-title">
            <details open={summaryOpen} onToggle={(event) => setSummaryOpen(event.currentTarget.open)}>
              <summary className="checkout-summary-toggle">
                <div className="checkout-section-heading"><h3 id="checkout-summary-title">ملخص طلبك</h3><span>{quantity === 1 ? 'منتج واحد' : `${quantity} منتجات`}</span></div>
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
              <div><strong>{delivery ? 'توصيل إلى موقعك' : 'استلام شخصي'}</strong><span>{delivery ? address || 'الموقع المحدد في السلة' : branchName}</span></div>
            </div>
            </details>
          </aside>

          <div className="checkout-fields">
            <section className="checkout-recipient" aria-labelledby="checkout-recipient-title">
              <h3 id="checkout-recipient-title">بيانات المستلم</h3>
              <div className="checkout-recipient-row">
                <div className="checkout-contact"><strong>{customerName}</strong><span dir="ltr">{phone}</span></div>
                <button className="checkout-edit" type="button" disabled={processing} onClick={() => { setPhoneDraft(phone); setEditingPhone(!editingPhone); setError('') }} aria-expanded={editingPhone} aria-controls="checkout-phone-editor">{editingPhone ? 'إلغاء' : 'تعديل الرقم'}</button>
              </div>
              {editingPhone && (
                <div id="checkout-phone-editor" className="checkout-phone-editor">
                  <label htmlFor="checkout-phone">رقم الجوال</label>
                  <div>
                    <input id="checkout-phone" name="tel" type="tel" inputMode="tel" autoComplete="tel-national" dir="ltr" value={phoneDraft} onChange={(event) => { setPhoneDraft(event.target.value); setError('') }} disabled={processing} aria-describedby={error ? 'checkout-error' : undefined} autoFocus />
                    <button className="checkout-edit" type="button" onClick={savePhone} disabled={processing}>حفظ</button>
                  </div>
                </div>
              )}
              <p className="checkout-caption">لتحديثات الطلب والتواصل عند {delivery ? 'التوصيل' : 'جاهزيته'}.</p>
            </section>

            <section className="checkout-payment" aria-labelledby="checkout-payment-title">
              <h3 id="checkout-payment-title">طريقة الدفع</h3>
              <div className="checkout-methods" role="radiogroup" aria-labelledby="checkout-payment-title">
                <label className={`checkout-method ${method === 'whatsapp_pay' ? 'selected' : ''}`}>
                  <input type="radio" name="checkout-method" value="whatsapp_pay" checked={method === 'whatsapp_pay'} onChange={() => selectMethod('whatsapp_pay')} disabled={processing} />
                  <span className="checkout-method-name">تحويل بنكي أو رابط دفع مباشر (عبر واتساب)</span>
                  <span className="checkout-cash-mark">{I.wa}</span>
                </label>
                <label className={`checkout-method ${method === 'cash' ? 'selected' : ''}`}>
                  <input type="radio" name="checkout-method" value="cash" checked={method === 'cash'} onChange={() => selectMethod('cash')} disabled={processing} />
                  <span className="checkout-method-name">الدفع عند الاستلام</span>
                  <span className="checkout-cash-mark">{I.cash}</span>
                </label>
              </div>
              <p className="checkout-payment-note">
                {method === 'cash'
                  ? (delivery ? 'يُدفع المبلغ نقدًا أو بالشبكة عند استلام الطلب من المندوب.' : 'يُدفع المبلغ نقدًا أو بالشبكة عند الاستلام.')
                  : 'نتواصل معك عبر واتساب لتزويدك ببيانات التحويل البنكي أو رابط الدفع الآمن. لا يجمع المتجر أي بيانات بطاقات بنكية مباشرة، وسيتم تفعيل Apple Pay والبطاقات حصراً عبر نموذج بوابة الدفع الرسمية عند استكمال الربط.'}
              </p>
            </section>
            {error && <div className="checkout-error" id="checkout-error" role="alert">{error}</div>}
          </div>
        </div>

        <footer className="checkout-footer">
          <div><span>إجمالي الطلب</span><strong>{money(total)}</strong></div>
          <button className="checkout-submit" type="submit" disabled={processing}>{processing ? 'جارٍ تأكيد طلبك…' : 'تأكيد الطلب'}</button>
        </footer>
      </form>
    </div>
  )
}
