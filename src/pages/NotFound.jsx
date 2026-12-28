import { Link } from 'react-router-dom'

export function NotFound() {
  return (
    <div className="container kifaf-page-container" style={{ padding: '64px 0', textAlign: 'center' }}>
      <div className="panel" style={{ maxWidth: 480, margin: '0 auto', textAlign: 'center', padding: '36px 24px' }}>
        <div
          dir="ltr"
          style={{
            fontSize: 52,
            fontWeight: 700,
            lineHeight: 1,
            color: 'var(--brand-burgundy, #6e1f27)',
            marginBottom: 12,
          }}
        >
          404
        </div>
        <h1 style={{ fontSize: 22, marginBottom: 10 }}>الصفحة غير موجودة</h1>
        <p style={{ color: 'var(--muted)', margin: '0 0 24px', lineHeight: 1.7 }}>
          عذراً، الرابط الذي تحاول زيارته غير متاح أو ربما تم نقله. يمكنك العودة إلى القائمة الرئيسية لمتابعة التسوق.
        </p>
        <div className="actions missing-order-actions" style={{ justifyContent: 'center' }}>
          <Link to="/" className="btn btn-gold">
            العودة إلى القائمة الرئيسية
          </Link>
          <Link to="/account" className="btn btn-ghost">
            حسابي
          </Link>
        </div>
      </div>
    </div>
  )
}
