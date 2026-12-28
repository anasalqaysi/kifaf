import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { LEGAL_POLICIES } from '../components/LegalModals.jsx'

const POLICY_KEYS = ['refund', 'shipping', 'terms', 'privacy']

export function PolicyPage({ policyKey }) {
  const policy = LEGAL_POLICIES[policyKey]

  useEffect(() => {
    if (!policy) return
    const prevTitle = document.title
    document.title = `${policy.title} — كِفاف | Kifaf`
    return () => {
      document.title = prevTitle
    }
  }, [policy])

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
          const item = LEGAL_POLICIES[key]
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
            <strong>كِفاف (Kifaf)</strong>
          </div>
          <div>
            <span>وثيقة العمل الحر</span>
            <strong dir="ltr">FL-912154638</strong>
          </div>
          <div>
            <span>العنوان</span>
            <strong>جازان - حي الشاطئ</strong>
          </div>
          <div>
            <span>الحالة الضريبية</span>
            <strong>غير خاضع لضريبة القيمة المضافة</strong>
          </div>
          <div>
            <span>الجوال / واتساب</span>
            <strong>
              <a href="https://wa.me/966559457945" target="_blank" rel="noreferrer" dir="ltr">
                0559457945
              </a>
            </strong>
          </div>
          <div>
            <span>البريد الإلكتروني</span>
            <strong>
              <a href="mailto:kifaf.cafe@gmail.com" dir="ltr">
                kifaf.cafe@gmail.com
              </a>
            </strong>
          </div>
        </div>
      </section>
    </div>
  )
}
