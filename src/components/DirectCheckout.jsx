import { useRef, useState } from 'react'
import { money } from '../store.jsx'
import { formatSaudiPhone, isValidSaudiPhone } from '../utils/phoneUtils.js'
import { I } from './icons.jsx'
import { useOverlay } from './useOverlay.js'
import { CheckoutSummary, CheckoutRecipient, CheckoutPolicyNotice, useDesktopSummaryOpen } from './CheckoutShared.jsx'
import '../styles/checkout.css'
import '../styles/directCheckout.css'

export default function DirectCheckout({
  total,
  subtotal,
  couponDiscount,
  pointsDiscount,
  deliveryFee,
  items,
  customerName,
  customerPhone,
  type,
  address,
  branchName,
  onConfirm,
  onClose,
}) {
  const [group, setGroup] = useState('whatsapp') // 'whatsapp' | 'cash'
  const [phone, setPhone] = useState(customerPhone)
  const [phoneDraft, setPhoneDraft] = useState(customerPhone)
  const [editingPhone, setEditingPhone] = useState(() => !isValidSaudiPhone(customerPhone))
  const [summaryOpen, setSummaryOpen] = useDesktopSummaryOpen()
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')
  const submitting = useRef(false)
  const dialogRef = useOverlay(() => {
    if (!submitting.current) onClose()
  })

  const delivery = type === 'delivery'

  const savePhone = () => {
    const normalized = formatSaudiPhone(editingPhone ? phoneDraft : phone)
    if (!isValidSaudiPhone(normalized)) {
      setEditingPhone(true)
      setError('أدخل رقم جوال سعودي صحيح يبدأ بـ 05 ويتكون من 10 أرقام للتواصل معك عبر واتساب.')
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

    const finalMethod = group === 'cash' ? 'cash' : 'whatsapp_pay'
    submitting.current = true
    setProcessing(true)
    try {
      await onConfirm({ paymentMethod: finalMethod, confirmedPhone })
    } catch (err) {
      setError(err.message || 'تعذر تأكيد الطلب. حاول مجددًا.')
    } finally {
      submitting.current = false
      setProcessing(false)
    }
  }

  return (
    <div
      className="modal payment-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="direct-checkout-title"
      aria-busy={processing}
      onClick={() => {
        if (!submitting.current) onClose()
      }}
    >
      <form
        className="box payment-modal-box checkout direct-checkout"
        ref={dialogRef}
        tabIndex={-1}
        onSubmit={confirm}
        onClick={(event) => event.stopPropagation()}
        noValidate
      >
        <header className="checkout-header">
          <div>
            <span className="checkout-store">
              كِفاف <span dir="ltr">home cafe</span>
            </span>
            <h2 id="direct-checkout-title">تأكيد الطلب وتنسيق الدفع</h2>
          </div>
          <button
            className="checkout-close"
            type="button"
            disabled={processing}
            onClick={onClose}
            aria-label="العودة إلى السلة"
          >
            {I.x}
          </button>
        </header>

        <div className="checkout-body">
          <CheckoutSummary
            idPrefix="direct"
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
              idPrefix="direct"
              title="بيانات المستلم ورقم الواتساب"
              phoneLabel="رقم الجوال (المربوط بواتساب)"
              caption={`نتواصل معك عبر هذا الرقم لإرسال بيانات الدفع وتحديثات ${delivery ? 'التوصيل' : 'جاهزية الطلب'}.`}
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

            <section className="checkout-payment" aria-labelledby="direct-payment-title">
              <h3 id="direct-payment-title">طريقة السداد</h3>
              <div className="checkout-methods" role="radiogroup" aria-labelledby="direct-payment-title">
                <label className={`checkout-method checkout-method-direct ${group === 'whatsapp' ? 'selected' : ''}`}>
                  <input
                    type="radio"
                    name="direct-checkout-method"
                    value="whatsapp"
                    checked={group === 'whatsapp'}
                    onChange={() => setGroup('whatsapp')}
                    disabled={processing}
                  />
                  <span className="direct-method-copy">
                    <span className="direct-method-title">تحويل بنكي أو رابط دفع مباشر</span>
                    <span className="direct-method-sub">نتواصل معك فور اعتماد الطلب لتزويدك بالحساب البنكي أو رابط الدفع</span>
                  </span>
                  <span className="direct-method-badge">
                    {I.wa}
                    <span>عبر واتساب</span>
                  </span>
                </label>

                <label className={`checkout-method checkout-method-direct ${group === 'cash' ? 'selected' : ''}`}>
                  <input
                    type="radio"
                    name="direct-checkout-method"
                    value="cash"
                    checked={group === 'cash'}
                    onChange={() => setGroup('cash')}
                    disabled={processing}
                  />
                  <span className="direct-method-copy">
                    <span className="direct-method-title">الدفع عند الاستلام</span>
                    <span className="direct-method-sub">
                      {delivery
                        ? 'الدفع نقداً أو بالشبكة عند استلام الطلب من كابتن التوصيل'
                        : 'الدفع نقداً أو بالشبكة عند الاستلام'}
                    </span>
                  </span>
                  <span className="checkout-cash-mark">{I.cash}</span>
                </label>
              </div>

              {group === 'whatsapp' && (
                <div className="direct-coordination-panel">
                  <ol className="direct-steps-list">
                    <li>
                      <span className="direct-step-num" aria-hidden="true">1</span>
                      <span><strong>اعتمد طلبك الآن</strong> ليصل فوراً لكاشير المقهى برقم متابعة خاص.</span>
                    </li>
                    <li>
                      <span className="direct-step-num" aria-hidden="true">2</span>
                      <span><strong>نرسل لك الحساب البنكي أو رابط الدفع</strong> عبر واتساب، ويمكنك أيضاً مراسلتنا مباشرة بضغطة زر من صفحة الطلب.</span>
                    </li>
                    <li>
                      <span className="direct-step-num" aria-hidden="true">3</span>
                      <span><strong>يبدأ الباريستا تحضير قهوتك</strong> فور تأكيد الدفع وتتابع مراحلها مباشرة.</span>
                    </li>
                  </ol>
                </div>
              )}

              {group === 'cash' && (
                <p className="checkout-payment-note">
                  {delivery
                    ? 'يُسجّل طلبك فوراً ويتم الدفع عند وصول كابتن التوصيل إلى موقعك.'
                    : 'يُسجّل طلبك فوراً ويتم الدفع عند استلام الطلب.'}
                </p>
              )}
            </section>

            {error && (
              <div className="checkout-error" id="direct-checkout-error" role="alert">
                {error}
              </div>
            )}
          </div>
        </div>

        <CheckoutPolicyNotice />
        <footer className="checkout-footer">
          <div>
            <span>إجمالي الطلب</span>
            <strong>{money(total)}</strong>
          </div>
          <button className="checkout-submit" type="submit" disabled={processing}>
            {processing
              ? 'جارٍ اعتماد طلبك…'
              : group === 'whatsapp'
                ? 'اعتماد الطلب ومتابعة الدفع'
                : 'تأكيد الطلب'}
          </button>
        </footer>
      </form>
    </div>
  )
}
