import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../store.jsx'
import { getLegalPolicies } from '../utils/legalPolicies.jsx'
import { formatSaudiPhone } from '../utils/phoneUtils.js'
import { normalizeWhatsappNumber } from '../utils/paymentMethods.js'

const POLICY_KEYS = ['refund', 'shipping', 'terms', 'privacy']

export function PolicyPage({ policyKey }) {
  const { db } = useStore()
  const settings = db.settings || {}
  const storeName = settings.name || 'كفاف'
  const policies = getLegalPolicies(settings)
  const policy = policies[policyKey]

  const waDigits = normalizeWhatsappNumber(settings.whatsapp)
  const displayPhone = waDigits ? formatSaudiPhone(waDigits) : ''
  const email = String(settings.email || '').trim()
  const licenseNo = String(settings.licenseNo || '').trim()
  const taxNote = String(settings.taxNote || 'غير خاضع لضريبة القيمة المضافة').trim()
  const address = String(settings.address || '').trim()

  useEffect(() => {
    if (!policy) return
    const prevTitle = document.title
    document.title = `${policy.title} — ${storeName}`
    return () => {
      document.title = prevTitle
    }
  }, [policy, storeName])

  if (!policy) return null

  return (
    <div className="container kifaf-page-container policy-page">
      <div className="policy-page-top">
        <Link to="/" className="btn btn-ghost btn-sm">
          ← العودة للقائمة
        </Link>
      </div>

      <header className="page-head policy-page-head">
        <div className="eyebrow">السياسات القانونية والتنظيمية</div>
        <h1>{policy.title}</h1>
      </header>

      <nav className="policy-page-tabs" aria-label="الانتقال بين السياسات">
        {POLICY_KEYS.map((key) => {
          const item = policies[key]
          return (
            <Link
              key={key}
              to={item.path}
              className={`chip${key === policyKey ? ' on' : ''}`}
              aria-current={key === policyKey ? 'page' : undefined}
            >
              {item.title}
            </Link>
          )
        })}
      </nav>

      <article className="panel policy-page-card">
        {policy.content}
      </article>

      <section className="panel policy-page-contact" aria-label="بيانات التاجر والتواصل">
        <h3>بيانات المتجر والتواصل</h3>
        <div className="policy-contact-grid">
          <div>
            <span>الاسم التجاري</span>
            <strong>{storeName}</strong>
          </div>
          {licenseNo && (
            <div>
              <span>وثيقة العمل الحر</span>
              <strong dir="ltr">{licenseNo}</strong>
            </div>
          )}
          {address && (
            <div>
              <span>العنوان</span>
              <strong>{address}</strong>
            </div>
          )}
          {taxNote && (
            <div>
              <span>الحالة الضريبية</span>
              <strong>{taxNote}</strong>
            </div>
          )}
          {waDigits && (
            <div>
              <span>الجوال / واتساب</span>
              <strong>
                <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" dir="ltr">
                  {displayPhone}
                </a>
              </strong>
            </div>
          )}
          {email && (
            <div>
              <span>البريد الإلكتروني</span>
              <strong>
                <a href={`mailto:${email}`} dir="ltr">
                  {email}
                </a>
              </strong>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
