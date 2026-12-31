import { useRef, useState } from 'react'
import { money } from '../store.jsx'
import { formatSaudiPhone, isValidSaudiPhone } from '../utils/phoneUtils.js'
import { authorizeGatewayPayment } from '../utils/paymentMethods.js'
import { I } from './icons.jsx'
import { useOverlay } from './useOverlay.js'
import { CheckoutSummary, CheckoutRecipient, CheckoutPolicyNotice, useDesktopSummaryOpen } from './CheckoutShared.jsx'
import '../styles/checkout.css'

export default function Checkout({ total, subtotal, couponDiscount, pointsDiscount, deliveryFee, items, customerName, customerPhone, type, address, branchName, onConfirm, onClose }) {
  const [method, setMethod] = useState('whatsapp_pay')
  const [phone, setPhone] = useState(customerPhone)
  const [phoneDraft, setPhoneDraft] = useState(customerPhone)
  const [editingPhone, setEditingPhone] = useState(() => !isValidSaudiPhone(customerPhone))
  const [summaryOpen, setSummaryOpen] = useDesktopSummaryOpen()
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')
  const submitting = useRef(false)
  const dialogRef = useOverlay(() => { if (!submitting.current) onClose() })
  const delivery = type === 'delivery'

  const selectMethod = (nextMethod) => {
    setMethod(nextMethod)
  }

  const savePhone = () => {
    const normalized = formatSaudiPhone(editingPhone ? phoneDraft : phone)
    if (!isValidSaudiPhone(normalized)) {
      setEditingPhone(true)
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
          <CheckoutSummary
            idPrefix="checkout"
            total={total}
            subtotal={subtotal}
            couponDiscount={couponDiscount}
            pointsDiscount={pointsDiscount}
            deliveryFee={deliveryFee}
            items={items}
            delivery={delivery}
            address={address}
            branchName={branchName}
            summaryOpen={summaryOpen}
            setSummaryOpen={setSummaryOpen}
          />

          <div className="checkout-fields">
            <CheckoutRecipient
              idPrefix="checkout"
              title="بيانات المستلم"
              phoneLabel="رقم الجوال"
              caption={`لتحديثات الطلب والتواصل عند ${delivery ? 'التوصيل' : 'جاهزيته'}.`}
              customerName={customerName}
              phone={phone}
              phoneDraft={phoneDraft}
              setPhoneDraft={setPhoneDraft}
              editingPhone={editingPhone}
              setEditingPhone={setEditingPhone}
              processing={processing}
              error={error}
              setError={setError}
              onSavePhone={savePhone}
            />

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

        <CheckoutPolicyNotice />
        <footer className="checkout-footer">
          <div><span>إجمالي الطلب</span><strong>{money(total)}</strong></div>
          <button className="checkout-submit" type="submit" disabled={processing}>{processing ? 'جارٍ تأكيد طلبك…' : 'تأكيد الطلب'}</button>
        </footer>
      </form>
    </div>
  )
}
