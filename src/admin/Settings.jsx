import { useState } from 'react'
import { useStore } from '../store.jsx'
import { DEFAULT_PAYMENT_SETTINGS } from '../utils/paymentMethods.js'
import { Field, Head } from './AdminShared.jsx'
import { NumInput } from '../components/NumInput.jsx'

export function Settings() {
  const { db, saveSettings, savePaymentSettings, resetAll, notify } = useStore()
  const [s, setS] = useState(db.settings)
  const [p, setP] = useState(() => ({
    ...DEFAULT_PAYMENT_SETTINGS,
    ...(db.paymentSettings || {}),
  }))
  const [saving, setSaving] = useState(false)

  const set = (k, num) => (e) => setS({ ...s, [k]: num ? Number(e.target.value) : e.target.value })
  const setPay = (k) => (e) => setP({ ...p, [k]: e.target.value })

  const handleSaveAllSettings = async (e) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    try {
      const checkoutMode = p.checkoutMode === 'gateway' ? 'gateway' : 'direct'
      const [settingsOk, paymentOk] = await Promise.all([
        saveSettings({ ...s, checkoutMode }),
        savePaymentSettings({ ...p, checkoutMode }),
      ])
      if (settingsOk && paymentOk) {
        notify('تم حفظ الإعدادات وواجهة الدفع بنجاح')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Head title="الإعدادات" />
      <form
        className="form"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))', gap: 20, alignItems: 'start' }}
        onSubmit={handleSaveAllSettings}
      >
        <div className="panel form">
          <h3>بيانات المقهى ونظام الولاء</h3>
          <div className="two compact-fields">
            <Field label="اسم المقهى"><input value={s.name} onChange={set('name')} /></Field>
            <Field label="رقم واتساب"><input value={s.whatsapp} onChange={set('whatsapp')} placeholder="055XXXXXXX أو 96655XXXXXXX" dir="ltr" /></Field>
          </div>
          <Field label="العنوان"><input value={s.address || ''} onChange={set('address')} /></Field>
          <div className="two compact-fields">
            <Field label="البريد الإلكتروني"><input type="email" dir="ltr" placeholder="name@example.com" value={s.email || ''} onChange={set('email')} /></Field>
            <Field label="رابط تيك توك"><input type="url" dir="ltr" placeholder="https://www.tiktok.com/@..." value={s.tiktok || ''} onChange={set('tiktok')} /></Field>
          </div>
          <div className="two compact-fields">
            <Field label="رقم وثيقة العمل الحر"><input dir="ltr" placeholder="FL-..." value={s.licenseNo || ''} onChange={set('licenseNo')} /></Field>
            <Field label="الحالة الضريبية"><input placeholder="غير خاضع لضريبة القيمة المضافة" value={s.taxNote || ''} onChange={set('taxNote')} /></Field>
          </div>
          <Field label="ساعات العمل"><textarea rows={3} value={s.hours} onChange={set('hours')} placeholder={'الفترة الصباحية: من 7 صباحاً إلى 12 ظهراً\nالفترة المسائية: من 4 عصراً إلى 11 مساءً'} style={{ resize: 'vertical' }} /></Field>
          <h3 style={{ marginTop: 8 }}>نظام الولاء</h3>
          <div className="two compact-fields">
            <Field label="نقاط لكل ريال"><NumInput min="0" step="0.1" value={s.pointsPerRiyal} onChange={set('pointsPerRiyal', true)} /></Field>
            <Field label="نقاط الترحيب عند التسجيل"><NumInput min="0" step="1" value={s.welcomePoints ?? 20} onChange={set('welcomePoints', true)} /></Field>
          </div>
          <div className="two compact-fields">
            <Field label="نقاط الاستبدال"><NumInput min="1" step="1" value={s.redeemPoints} onChange={set('redeemPoints', true)} /></Field>
            <Field label="قيمة الخصم عند الاستبدال بالريال"><NumInput min="1" value={s.redeemValue} onChange={set('redeemValue', true)} /></Field>
          </div>
          <div className="actions" style={{ marginTop: 8 }}>
            <button className="btn btn-gold" type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ جميع الإعدادات'}</button>
            <button type="button" className="btn btn-danger" disabled={saving} onClick={() => confirm('سيتم مسح كل البيانات وإعادة البيانات التجريبية. متأكد؟') && resetAll()}>إعادة ضبط البيانات</button>
          </div>
        </div>

        <div className="panel form">
          <h3>واجهة الدفع وبيانات التحويل</h3>
          <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '-4px 0 8px', lineHeight: 1.6 }}>
            اختر الواجهة التي تظهر للعملاء عند إتمام الطلب. واجهة بوابة الدفع الإلكتروني محفوظة بالكامل لتفعيلها متى ما ربطت مزود الدفع مستقبلاً.
          </p>

          <div style={{ display: 'grid', gap: 10 }}>
            {[
              [
                'direct',
                'واجهة التنسيق المباشر (الحالية — بدون بوابة دفع)',
                'يعتمد العميل طلبه، وتتواصل معه عبر واتساب لإرسال الحساب البنكي أو رابط الدفع (مع خيار الدفع عند الاستلام).',
              ],
              [
                'gateway',
                'واجهة بوابة الدفع الإلكتروني المحفوظة (Apple Pay والبطاقات)',
                'تُعرض خيارات Apple Pay والبطاقة البنكية والدفع عند الاستلام (تُفعّل عند إتمام الربط مع مزود الدفع).',
              ],
            ].map(([modeKey, title, desc]) => {
              const active = (p.checkoutMode || 'direct') === modeKey
              return (
                <label
                  key={modeKey}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '20px minmax(0, 1fr)',
                    gap: 10,
                    alignItems: 'start',
                    padding: '12px 14px',
                    borderRadius: 12,
                    cursor: 'pointer',
                    border: active ? '1.5px solid var(--gold-2)' : '1px solid var(--line)',
                    background: active ? 'rgba(214, 167, 106, 0.1)' : 'var(--bg-2)',
                  }}
                >
                  <input
                    type="radio"
                    name="checkout-ui-mode"
                    checked={active}
                    onChange={() => setP({ ...p, checkoutMode: modeKey })}
                    style={{ width: 18, height: 18, marginTop: 3, accentColor: 'var(--gold-2)' }}
                  />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: active ? 'var(--gold-2)' : 'var(--cream)' }}>
                      {title}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3, lineHeight: 1.5 }}>
                      {desc}
                    </div>
                  </div>
                </label>
              )
            })}
          </div>

          <h4 style={{ marginTop: 12, marginBottom: 0, color: 'var(--gold-2)', fontSize: 14 }}>
            بيانات الحساب البنكي ورابط الدفع (تُرسل بضغطة زر من الطلبات)
          </h4>
          <div className="two compact-fields">
            <Field label="اسم البنك">
              <input placeholder="مثال: مصرف الراجحي" value={p.bankName || ''} onChange={setPay('bankName')} />
            </Field>
            <Field label="اسم صاحب الحساب">
              <input placeholder="اسم المؤسسة أو الحساب" value={p.accountHolder || ''} onChange={setPay('accountHolder')} />
            </Field>
          </div>
          <Field label="رقم الآيبان (IBAN)">
            <input dir="ltr" placeholder="SA00 0000 0000 0000 0000 0000" value={p.iban || ''} onChange={setPay('iban')} />
          </Field>
          <div className="two compact-fields">
            <Field label="رقم التحويل السريع / STC Pay (اختياري)">
              <input dir="ltr" placeholder="05XXXXXXXX" value={p.stcPayPhone || ''} onChange={setPay('stcPayPhone')} />
            </Field>
            <Field label="رابط دفع افتراضي (اختياري)">
              <input dir="ltr" placeholder="https://..." value={p.defaultPaymentLink || ''} onChange={setPay('defaultPaymentLink')} />
            </Field>
          </div>

          <div className="actions" style={{ marginTop: 8 }}>
            <button className="btn btn-gold" type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ إعدادات الدفع'}</button>
          </div>
        </div>
      </form>
    </>
  )
}
