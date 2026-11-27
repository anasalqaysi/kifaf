import { useEffect, useRef, useState } from 'react'
import { money } from '../store.jsx'
import { formatSaudiPhone, isValidSaudiPhone } from '../utils/phoneUtils.js'
import { authorizeGatewayPayment } from '../utils/paymentMethods.js'
import { I } from './icons.jsx'
import { useOverlay } from './useOverlay.js'
import '../styles/checkout.css'

const emptyCardDetails = { number: '', name: '', expiry: '', cvv: '' }
const cardDigits = (value) => value
  .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
  .replace(/\D/g, '')

export default function Checkout({ total, subtotal, couponDiscount, pointsDiscount, deliveryFee, items, customerName, customerPhone, type, address, branchName, onConfirm, onClose }) {
  const [method, setMethod] = useState('apple_pay')
  const [cardDetails, setCardDetails] = useState(emptyCardDetails)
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
    setCardDetails(emptyCardDetails)
  }

  const updateCardDetail = (field, value) => {
    setCardDetails((details) => ({ ...details, [field]: value }))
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
        cardDetails,
      })
      await onConfirm({
        paymentMethod: method,
        confirmedPhone,
        paymentTransactionId: paymentAuth.transactionId,
      })
      setCardDetails(emptyCardDetails)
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
            <span className="checkout-store">كفاف <span dir="ltr">mini cafe</span></span>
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
              {items.map(({ id, qty, p }) => (
                <li key={id}>
                  <img src={p.img} alt="" width="42" height="42" />
                  <div><span>{p.name}</span><small>الكمية: {qty}</small></div>
                  <strong>{money(p.price * qty)}</strong>
                </li>
              ))}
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
              <div><strong>{delivery ? 'توصيل إلى موقعك' : 'استلام من الفرع'}</strong><span>{delivery ? address || 'الموقع المحدد في السلة' : branchName}</span></div>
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
                <label className={`checkout-method ${method === 'apple_pay' ? 'selected' : ''}`}>
                  <input type="radio" name="checkout-method" value="apple_pay" checked={method === 'apple_pay'} onChange={() => selectMethod('apple_pay')} disabled={processing} />
                  <span className="checkout-method-name" dir="ltr">Apple Pay</span>
                  <img className="checkout-apple-mark" src="/payment/apple-pay.svg" alt="" width="64" height="41" />
                </label>
                <label className={`checkout-method ${method === 'card' ? 'selected' : ''}`}>
                  <input type="radio" name="checkout-method" value="card" checked={method === 'card'} onChange={() => selectMethod('card')} disabled={processing} />
                  <span className="checkout-method-name">بطاقة بنكية</span>
                  <span className="checkout-card-marks" dir="ltr">
                    <img src="/payment/mada.svg" alt="مدى" width="46" height="16" />
                    <img src="/payment/visa.svg" alt="Visa" width="64" height="39" />
                    <img src="/payment/mastercard.svg" alt="Mastercard" width="38" height="24" />
                  </span>
                </label>
                <label className={`checkout-method ${method === 'cash' ? 'selected' : ''}`}>
                  <input type="radio" name="checkout-method" value="cash" checked={method === 'cash'} onChange={() => selectMethod('cash')} disabled={processing} />
                  <span className="checkout-method-name">{delivery ? 'عند الاستلام' : 'في الفرع'}</span>
                  <span className="checkout-cash-mark">{I.cash}</span>
                </label>
              </div>
              {method === 'card' && (
                <fieldset className="checkout-card-fields" disabled={processing} aria-describedby="checkout-card-caption">
                  <legend>بيانات البطاقة</legend>
                  <p id="checkout-card-caption" className="checkout-card-caption">جميع عمليات الدفع مشفرة ومحمية وفق أعلى معايير الأمان المصرفي (PCI-DSS).</p>
                  <div className="checkout-card-grid">
                    <div className="checkout-card-field checkout-card-field-wide">
                      <label htmlFor="checkout-card-number">رقم البطاقة</label>
                      <input id="checkout-card-number" type="text" inputMode="numeric" autoComplete="off" dir="ltr" placeholder="0000 0000 0000 0000" maxLength={23} value={cardDetails.number} onChange={(event) => updateCardDetail('number', cardDigits(event.target.value).slice(0, 19).match(/.{1,4}/g)?.join(' ') || '')} />
                    </div>
                    <div className="checkout-card-field checkout-card-field-wide">
                      <label htmlFor="checkout-card-name">اسم حامل البطاقة</label>
                      <input id="checkout-card-name" type="text" autoComplete="off" placeholder="الاسم كما يظهر على البطاقة" maxLength={100} value={cardDetails.name} onChange={(event) => updateCardDetail('name', event.target.value)} />
                    </div>
                    <div className="checkout-card-field">
                      <label htmlFor="checkout-card-expiry">تاريخ الانتهاء</label>
                      <input id="checkout-card-expiry" type="text" inputMode="numeric" autoComplete="off" dir="ltr" placeholder="MM/YY" maxLength={5} value={cardDetails.expiry} onChange={(event) => {
                        const digits = cardDigits(event.target.value).slice(0, 4)
                        updateCardDetail('expiry', digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits)
                      }} />
                    </div>
                    <div className="checkout-card-field">
                      <label htmlFor="checkout-card-cvv">رمز الأمان (CVV)</label>
                      <input id="checkout-card-cvv" type="password" inputMode="numeric" autoComplete="off" dir="ltr" placeholder="CVV" maxLength={4} value={cardDetails.cvv} onChange={(event) => updateCardDetail('cvv', cardDigits(event.target.value).slice(0, 4))} />
                    </div>
                  </div>
                </fieldset>
              )}
              <p className="checkout-payment-note">{method === 'cash' ? (delivery ? 'يُدفع المبلغ نقدًا أو بالشبكة عند استلام الطلب من المندوب.' : 'يُدفع المبلغ عند استلام الطلب من الفرع.') : 'الدفع الإلكتروني الفوري متاح عبر مدى، البطاقات الائتمانية (Visa / Mastercard)، و Apple Pay.'}</p>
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
