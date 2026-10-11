import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore, money, isValidSaudiPhone, formatSaudiPhone, normalizeDigits } from './store.jsx'
import { I } from './icons.jsx'
import { DEFAULT_BRANCH_COORDS } from './deliveryZones.js'
import { isActiveOrder } from './orderStatus.js'


export function ProductCard({ p }) {
  const { addToCart, getProductAvailability } = useStore()
  const avail = getProductAvailability ? getProductAvailability(p) : { available: (p.stock || 0) > 0, maxServings: p.stock || 0 }
  const out = !avail.available
  return (
    <article className="kifaf-card">
      <div className="kifaf-card-img-wrap">
        <img src={p.img} alt={p.name} loading="lazy" />
        <svg className="product-sparkles" viewBox="0 0 42 42" aria-hidden="true" focusable="false">
          <path className="product-sparkle-gold" d="M14 2C14 11 11 14 2 14C11 14 14 17 14 26C14 17 17 14 26 14C17 14 14 11 14 2Z" />
          <path className="product-sparkle-wine" d="M32 21C32 28 30 30 23 30C30 30 32 32 32 39C32 32 34 30 41 30C34 30 32 28 32 21Z" />
        </svg>
        {out && <span className="kifaf-out-badge">نفدت الكمية</span>}
      </div>
      <div className="kifaf-card-bottom">
        <h2 className="kifaf-card-title">{p.name}</h2>
        <div className="kifaf-card-price">{money(p.price)}</div>
        <button
          className="kifaf-add-btn"
          disabled={out}
          onClick={() => addToCart(p)}
          aria-label={out ? `نفدت كمية ${p.name}` : `إضافة ${p.name} للسلة`}
        >
          {!out && <span className="kifaf-add-symbol" aria-hidden="true">+</span>}
          {out ? 'غير متوفر' : 'أضف للسلة'}
        </button>
      </div>
    </article>
  )
}

export function Home() {
  const { db } = useStore()
  const items = (db.products || []).filter((p) => p.active !== false)

  return (
    <div className="kifaf-page-container">
      <h1 className="menu-heading" id="menu-heading">المشروبات</h1>
      {items.length === 0 && <div className="panel empty"><h2>المنيو قيد التحديث</h2><p>نجهّز لك خياراتنا. تفضل بزيارتنا قريبًا.</p></div>}
      <section className="kifaf-cards-grid" aria-labelledby="menu-heading">
        {items.map((p) => (
          <ProductCard key={p.id} p={p} />
        ))}
      </section>
    </div>
  )
}

/** المنيو هو الصفحة الرئيسية */
export const Menu = Home

export function Reserve() {
  const { user, addReservation, reservationLink, notify } = useStore()
  const [f, setF] = useState({ name: user?.name || '', phone: user?.phone || '', date: '', time: '', guests: 2, notes: '' })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const submit = (e) => {
    e.preventDefault()
    const r = addReservation(f)
    window.open(reservationLink(r), '_blank')
    notify('تم تسجيل طلب الحجز — أكمل الإرسال عبر واتساب')
  }
  const today = new Date().toISOString().slice(0, 10)
  return (
    <div className="container" style={{ maxWidth: 720 }}>
      <div className="page-head"><div className="eyebrow">حجز</div><h1>احجز طاولتك</h1><p>أرسل طلب الحجز وسيؤكده الفريق عبر واتساب.</p></div>
      <form className="panel form" onSubmit={submit}>
        <div className="two">
          <div><label htmlFor="rn">الاسم</label><input id="rn" required value={f.name} onChange={set('name')} /></div>
          <div><label htmlFor="rp">رقم الجوال</label><input id="rp" required inputMode="tel" value={f.phone} onChange={set('phone')} /></div>
        </div>
        <div className="two">
          <div><label htmlFor="rd">التاريخ</label><input id="rd" type="date" min={today} required value={f.date} onChange={set('date')} /></div>
          <div><label htmlFor="rt">الوقت</label><input id="rt" type="time" required value={f.time} onChange={set('time')} /></div>
        </div>
        <div><label htmlFor="rg">عدد الأشخاص</label><select id="rg" value={f.guests} onChange={set('guests')}>{[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n}>{n}</option>)}</select></div>
        <div><label htmlFor="rm">ملاحظات</label><textarea id="rm" rows="3" value={f.notes} onChange={set('notes')} /></div>
        <button className="btn btn-wa" type="submit">{I.wa} إرسال الحجز عبر واتساب</button>
      </form>
    </div>
  )
}




function CustomerOrderCard({ o, whatsappNumber }) {
  const { db } = useStore()
  const branchCoords = db.deliverySettings?.branchCoords || DEFAULT_BRANCH_COORDS
  const isDelivery = o.type === 'delivery'
  const isCancelled = o.status === 'ملغي'
  const isCompleted = o.status === 'مكتمل'

  const steps = [
    { key: 'جديد', label: 'تم الاستلام', icon: '🕒' },
    { key: 'قيد التحضير', label: 'جاري التحضير', icon: '☕' },
    { key: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام', label: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام', icon: isDelivery ? '🛵' : '🛍️' },
    { key: 'مكتمل', label: 'تم التسليم', icon: '✨' },
  ]

  let stepIdx = 0
  if (o.status === 'قيد التحضير') stepIdx = 1
  else if (o.status === 'جاهز للاستلام' || o.status === 'خرج للتوصيل' || o.status === 'جاهز') stepIdx = 2
  else if (o.status === 'مكتمل') stepIdx = 3

  const dateStr = o.createdAt
    ? new Date(o.createdAt).toLocaleDateString('ar-SA', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''

  const waText = encodeURIComponent(`مرحباً كفاف، أستفسر عن حالة طلبي #${o.no}`)

  return (
    <li
      className="customer-order-card"
      key={o.id}
      style={{
        background: 'var(--card, #fff)',
        border: '1.5px solid var(--line, #e2d7cd)',
        borderRadius: 16,
        padding: '18px 20px',
        marginBottom: 16,
        boxShadow: '0 4px 14px rgba(0,0,0,0.04)',
        listStyle: 'none',
      }}
    >
      {/* رأس بطاقة الطلب */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--cream, #eadbc8)' }}>
              طلب <bdi>#{o.no}</bdi>
            </h3>
            <span
              style={{
                fontSize: 12,
                padding: '3px 8px',
                borderRadius: 999,
                background: isDelivery ? 'rgba(31,138,76,0.12)' : 'rgba(214,167,106,0.15)',
                color: isDelivery ? '#1f8a4c' : 'var(--gold-2, #d6a76a)',
                fontWeight: 600,
              }}
            >
              {isDelivery ? '🛵 توصيل للموقع' : '☕ استلام من الفرع'}
            </span>
          </div>
          {dateStr && (
            <div style={{ fontSize: 12, color: 'var(--muted, #8e8076)', marginTop: 4 }}>
              {dateStr}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className={`pill s-${o.status?.split(' ')[0]}`} style={{ fontSize: 12 }}>
            {o.status}
          </span>
          <Link
            to={`/order/${o.id}`}
            className="btn btn-ghost btn-xs"
            style={{ padding: '5px 12px', fontSize: 12, borderRadius: 8 }}
          >
            تتبع مباشر ↗
          </Link>
        </div>
      </div>

      {/* شريط المسار والخطوات المباشر لكل طلب على حدة */}
      {!isCancelled ? (
        <div style={{ margin: '14px 0 18px', padding: '12px 14px', background: 'var(--bg-2, rgba(234,219,200,0.06))', borderRadius: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative', marginBottom: 6 }}>
            {/* خط الربط بين الخطوات */}
            <div
              style={{
                position: 'absolute',
                top: 14,
                left: '12%',
                right: '12%',
                height: 3,
                background: 'var(--line, #ddd)',
                zIndex: 0,
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: 14,
                right: '12%',
                width: `${(stepIdx / (steps.length - 1)) * 76}%`,
                height: 3,
                background: 'var(--gold-2, #d6a76a)',
                zIndex: 0,
                transition: 'width 0.4s ease',
              }}
            />

            {steps.map((st, i) => {
              const isPastOrCurrent = i <= stepIdx
              const isCurrent = i === stepIdx && !isCompleted
              return (
                <div
                  key={st.key}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 6,
                    zIndex: 1,
                    position: 'relative',
                    width: '24%',
                  }}
                >
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      background: isPastOrCurrent ? 'var(--brand-wine, #58101a)' : 'var(--bg-3, #fff)',
                      border: isPastOrCurrent ? '2px solid var(--gold-2, #d6a76a)' : '2px solid var(--line, #ccc)',
                      color: isPastOrCurrent ? 'var(--cream, #eadbc8)' : 'var(--muted, #999)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 13,
                      boxShadow: isCurrent ? '0 0 0 4px rgba(214,167,106,0.25)' : 'none',
                    }}
                  >
                    {st.icon}
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: isCurrent ? 700 : isPastOrCurrent ? 600 : 400,
                      color: isCurrent ? 'var(--gold-2, #d6a76a)' : isPastOrCurrent ? 'var(--cream, #eadbc8)' : 'var(--muted, #888)',
                      textAlign: 'center',
                    }}
                  >
                    {st.label}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        <div style={{ margin: '12px 0 16px', padding: '10px 14px', background: 'rgba(239, 68, 68, 0.1)', borderRadius: 10, color: 'var(--red)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span>⚠️</span>
          <span>تم إلغاء هذا الطلب. يمكنك طلب منتجات جديدة في أي وقت.</span>
        </div>
      )}

      {/* تفاصيل الأصناف والعنوان والمبلغ */}
      <div className="customer-order-details">
        <div>
          <div style={{ color: 'var(--muted, #8e8076)', fontSize: 12, marginBottom: 4 }}>الأصناف المطلوبة:</div>
          <div style={{ fontWeight: 500, color: 'var(--cream, #eadbc8)' }}>
            {Array.isArray(o.items) && o.items.length > 0
              ? o.items.map((i) => `${i.name} × ${i.qty}`).join('، ')
              : 'تفاصيل الأصناف'}
          </div>
          {o.address && isDelivery && (
            <div style={{ fontSize: 12, color: 'var(--muted, #8e8076)', marginTop: 4 }}>
              📍 {o.address}
            </div>
          )}
          {isDelivery && (o.mapLink || o.deliveryLocation) && (
            <div style={{ marginTop: 4 }}>
              <a
                href={o.mapLink || `https://maps.google.com/?q=${o.deliveryLocation.lat},${o.deliveryLocation.lng}`}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 12, color: '#1f8a4c', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}
              >
                🗺️ موقع التوصيل على Google Maps ↗
              </a>
            </div>
          )}
          {!isDelivery && (
            <div style={{ marginTop: 6, padding: '6px 10px', background: 'rgba(214,167,106,0.1)', borderRadius: 8, border: '1px solid rgba(214,167,106,0.25)' }}>
              <div style={{ fontSize: 12, color: 'var(--gold-2, #d6a76a)', fontWeight: 600 }}>
                ☕ استلام من الفرع: {branchCoords.name || 'كفاف — فرع جازان'}
              </div>
              <a
                href={`https://maps.google.com/?q=${branchCoords.lat},${branchCoords.lng}`}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 12,
                  color: 'var(--cream, #eadbc8)',
                  marginTop: 4,
                  textDecoration: 'none',
                  background: 'rgba(214,167,106,0.2)',
                  padding: '3px 8px',
                  borderRadius: 6,
                  fontWeight: 600,
                }}
              >
                🗺️ الاتجاهات إلى الفرع ↗
              </a>
            </div>
          )}
        </div>

        <div>
          <div style={{ color: 'var(--muted, #8e8076)', fontSize: 12, marginBottom: 4 }}>الإجمالي والدفع:</div>
          <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--gold-2, #d6a76a)' }}>
            {money(o.total)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted, #8e8076)', marginTop: 2 }}>
            {{ apple_pay: 'Apple Pay', card: 'بطاقة مدى/ائتمان', cash: 'عند الاستلام' }[o.paymentMethod] || 'مدفوع'}
          </div>
        </div>

        <div className="customer-order-actions">
          {whatsappNumber && (
            <a
              href={`https://wa.me/${whatsappNumber}?text=${waText}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-xs"
              style={{ padding: '6px 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              💬 مساعدة الباريستا
            </a>
          )}
          <Link
            to={`/order/${o.id}`}
            className="btn btn-gold btn-xs"
            style={{ padding: '6px 14px', fontSize: 12 }}
          >
            تتبع الطلب ↗
          </Link>
        </div>
      </div>
    </li>
  )
}

function ArchivedOrder({ order }) {
  const type = { pickup: 'استلام من الفرع', delivery: 'توصيل', dinein: 'داخل المقهى' }[order.type] || order.type
  const date = order.createdAt ? new Date(order.createdAt).toLocaleDateString('ar-SA', {
    year: 'numeric', month: 'short', day: 'numeric',
  }) : ''
  const payment = { apple_pay: 'Apple Pay', card: 'بطاقة مدى / ائتمان', cash: 'عند الاستلام' }[order.paymentMethod] || 'غير محدد'

  return (
    <li className="archived-order">
      <details>
        <summary>
          <span className="archive-order-identity">
            <strong>طلب <bdi>#{order.no}</bdi></strong>
            <span>{date}{date && type ? ' · ' : ''}{type}</span>
          </span>
          <span className={`pill s-${order.status?.split(' ')[0]}`}>{order.status}</span>
          <strong className="archive-order-total">{money(order.total)}</strong>
          <span className="archive-order-toggle"><span className="archive-show-label">التفاصيل</span><span className="archive-hide-label">إغلاق</span><span className="archive-chevron" aria-hidden="true">⌄</span></span>
        </summary>
        <div className="archive-order-details">
          <div className="archive-order-items">
            <h4>الأصناف</h4>
            {order.items?.length ? (
              <ul>{order.items.map((item, index) => <li key={`${item.id || item.name}-${index}`}><span>{item.name}</span><bdi>× {item.qty}</bdi></li>)}</ul>
            ) : <p>لا توجد تفاصيل أصناف مسجلة</p>}
          </div>
          <dl>
            <div><dt>طريقة الدفع</dt><dd>{payment}</dd></div>
            {order.createdAt && <div><dt>وقت الطلب</dt><dd>{new Date(order.createdAt).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })}</dd></div>}
            {order.address && order.type === 'delivery' && <div><dt>عنوان التوصيل</dt><dd>{order.address}</dd></div>}
            {order.note && <div><dt>ملاحظات الطلب</dt><dd>{order.note}</dd></div>}
          </dl>
        </div>
      </details>
    </li>
  )
}

export function Account() {
  const { db, user, signup, login, logout, updateCustomerPassword } = useStore()
  const nav = useNavigate()
  const [mode, setMode] = useState('login') // 'login' | 'signup' | 'forgot'
  const [f, setF] = useState({ name: '', phone: '', pass: '' })
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [archiveLimit, setArchiveLimit] = useState(8)

  // حالة تحديث كلمة المرور من إعدادات الحساب
  const [showPassModal, setShowPassModal] = useState(false)
  const [passData, setPassData] = useState({ current: '', next: '', confirm: '' })
  const [passErr, setPassErr] = useState('')
  const [passSuccess, setPassSuccess] = useState('')
  const [passLoading, setPassLoading] = useState(false)

  const handleUpdatePassword = async (e) => {
    e.preventDefault()
    setPassErr('')
    setPassSuccess('')
    const curP = String(passData.current || '').trim()
    const nextP = String(passData.next || '').trim()
    const confP = String(passData.confirm || '').trim()

    if (!curP) {
      setPassErr('يرجى إدخال كلمة المرور الحالية')
      return
    }
    if (!nextP || nextP.length < 4) {
      setPassErr('كلمة المرور الجديدة يجب ألا تقل عن 4 خانات')
      return
    }
    if (nextP !== confP) {
      setPassErr('كلمتا المرور غير متطابقتين')
      return
    }
    setPassLoading(true)
    try {
      const errorMsg = updateCustomerPassword({
        customerId: user?.id,
        currentPass: curP,
        newPass: nextP,
        isForced: false,
      })
      if (errorMsg) {
        setPassErr(errorMsg)
      } else {
        setPassSuccess('تم تحديث كلمة المرور بنجاح وحفظها بحسابك ✓')
        setPassData({ current: '', next: '', confirm: '' })
        setTimeout(() => {
          setShowPassModal(false)
          setPassSuccess('')
        }, 1800)
      }
    } catch (err) {
      console.error('Password update error:', err)
      setPassErr('حدث خطأ أثناء تحديث كلمة المرور، يرجى المحاولة مرة أخرى')
    } finally {
      setPassLoading(false)
    }
  }

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const cleanPhone = formatSaudiPhone(f.phone)
  const cafeWa = (db.settings?.whatsapp || '966500000000').replace(/[^0-9]/g, '')
  const waForgotUrl = `https://wa.me/${cafeWa}?text=${encodeURIComponent(
    `مرحباً مقهى كفاف ☕، نسيت كلمة المرور لحسابي وأرغب في استعادته وتعيين كلمة مرور جديدة.\nرقم جوالي المسجل هو: ${cleanPhone || '...'}`
  )}`

  const handleSubmit = (e) => {
    e.preventDefault()
    setErr('')
    const clean = formatSaudiPhone(f.phone)
    if (!isValidSaudiPhone(clean)) {
      setErr('يرجى إدخال رقم جوال سعودي يبدأ بـ 05 ويتكون من 10 أرقام')
      return
    }

    if (mode === 'login') {
      setLoading(true)
      const r = login({ phone: clean, pass: f.pass })
      setLoading(false)
      if (r) {
        setErr(r)
      } else {
        if (clean === '0500000000' || String(f.phone).toLowerCase().trim() === 'admin' || String(f.pass).trim() === 'admin123') {
          nav('/admin')
        } else {
          nav('/')
        }
      }
      return
    }

    if (mode === 'signup') {
      if (!f.name || !f.name.trim()) {
        setErr('يرجى إدخال الاسم')
        return
      }
      if (!f.pass || String(f.pass).length < 4) {
        setErr('كلمة المرور يجب ألا تقل عن 4 خانات')
        return
      }
      setLoading(true)
      const r = signup({ name: f.name.trim(), phone: clean, pass: f.pass })
      setLoading(false)
      if (r) setErr(r)
      else nav('/')
    }
  }

  if (!user) {
    return (
      <div className="container auth-page" style={{ maxWidth: 480 }}>
        <div className="page-head">
          <div className="eyebrow">حسابي</div>
          <h1>
            {mode === 'login'
              ? 'تسجيل الدخول'
              : (mode === 'signup' ? 'حساب جديد' : 'استعادة كلمة المرور')}
          </h1>
        </div>

        {mode === 'forgot' ? (
          <div className="panel form">
            <div style={{ background: 'var(--bg-2)', padding: 16, borderRadius: 14, border: '1px solid var(--line)', textAlign: 'center' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>🔑</div>
              <h3 style={{ fontSize: 16, marginBottom: 6 }}>نسيت كلمة المرور؟</h3>
              <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, margin: '0 0 16px' }}>
                لا تقلق! نقاطك وحسابك في أمان تام. تواصل مع إدارة مقهى كفاف عبر واتساب لمساعدتك في إعادة تعيين كلمة المرور وتفعيل دخولك فوراً.
              </p>

              <div>
                <label style={{ textAlign: 'right', display: 'block', fontSize: 12, marginBottom: 4 }}>رقم جوالك المسجل</label>
                <div className="saudi-phone-input-wrap" style={{ marginBottom: 12 }}>
                  <span className="saudi-flag-prefix">🇸🇦 +966</span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    dir="ltr"
                    placeholder="05XXXXXXXX"
                    value={f.phone}
                    onChange={(e) => setF({ ...f, phone: normalizeDigits(e.target.value) })}
                  />
                </div>
              </div>

              <a
                href={waForgotUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-whatsapp"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                <span>💬 تواصل مع الإدارة عبر واتساب لاستعادة الحساب</span>
              </a>
            </div>

            <div className="actions" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => { setMode('login'); setErr('') }}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                العودة لتسجيل الدخول
              </button>
            </div>
          </div>
        ) : (
          <form className="panel form" onSubmit={handleSubmit}>

            {mode === 'signup' && (
              <div>
                <label htmlFor="an">الاسم الكامل</label>
                <input id="an" required value={f.name} onChange={set('name')} placeholder="مثال: سارة أحمد" autoFocus />
              </div>
            )}

            <div>
              <label htmlFor="ap">رقم الجوال السعودي</label>
              <div className="saudi-phone-input-wrap">
                <span className="saudi-flag-prefix">🇸🇦 +966</span>
                <input
                  id="ap"
                  required
                  type="tel"
                  inputMode="numeric"
                  dir="ltr"
                  placeholder="05XXXXXXXX"
                  value={f.phone}
                  onChange={(e) => setF({ ...f, phone: normalizeDigits(e.target.value) })}
                />
              </div>
              <small style={{ color: 'var(--muted)', fontSize: 12, marginTop: 4, display: 'block' }}>
                يجب أن يبدأ بـ 05 ومكون من 10 أرقام (أو اكتب admin)
              </small>
            </div>

            <div>
              <label htmlFor="aw">كلمة المرور</label>
              <input
                id="aw"
                type="password"
                required
                value={f.pass}
                onChange={set('pass')}
                placeholder="••••••••"
              />
            </div>

            {err && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>{err}</div>}

            <button className="btn btn-gold" type="submit" disabled={loading} style={{ justifyContent: 'center' }}>
              {loading
                ? 'جاري المعالجة...'
                : (mode === 'login' ? 'دخول' : 'إنشاء الحساب (واكسب 20 نقطة) ✓')}
            </button>

            {mode === 'login' && (
              <div style={{ marginTop: 8, padding: '8px 12px', background: 'rgba(212,175,55,0.08)', borderRadius: 8, border: '1px dashed var(--gold-line)', textAlign: 'center' }}>
                <button
                  type="button"
                  onClick={() => {
                    setF({ ...f, phone: '0500000000', pass: 'admin123' })
                    setErr('')
                  }}
                  style={{ background: 'none', border: 'none', color: 'var(--gold-2)', fontSize: 12.5, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
                >
                  ⚡ تجربة سريعة: تعبئة بيانات مدير المقهى (0500000000 / admin123)
                </button>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', marginTop: 4 }}>
              {mode === 'login' ? (
                <>
                  <button
                    type="button"
                    style={{ color: 'var(--gold-2)', fontSize: 14 }}
                    onClick={() => { setMode('signup'); setErr('') }}
                  >
                    ليس لديك حساب؟ سجّل الآن (واكسب 20 نقطة ترحيبية)
                  </button>
                  <button
                    type="button"
                    style={{ color: 'var(--muted)', fontSize: 13 }}
                    onClick={() => { setMode('forgot'); setErr('') }}
                  >
                    نسيت كلمة المرور؟ تواصل مع الإدارة لمساعدتك
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  style={{ color: 'var(--gold-2)', fontSize: 14 }}
                  onClick={() => { setMode('login'); setErr('') }}
                >
                  لديك حساب بالفعل؟ سجّل الدخول
                </button>
              )}
            </div>

            <div style={{ fontSize: 12, color: 'var(--muted)', borderTop: '1px solid var(--line)', paddingTop: 12, marginTop: 12 }}>
              تجربة: عميل 0551111111 / 1234 — مدير 0500000000 / admin123
            </div>
          </form>
        )}
      </div>
    )
  }

  const mine = db.orders
    .filter((o) => o.customerId === user.id || (user.phone && o.phone === user.phone))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  const activeOrders = mine.filter(isActiveOrder)
  const archivedOrders = mine.filter((order) => !isActiveOrder(order))
  const s = db.settings || {}
  const userPts = Number(user?.points) || 0
  const redeemPointsVal = Math.max(1, Number(s.redeemPoints) || 100)
  const progress = userPts % redeemPointsVal
  return (
    <div className="account-page">
      <header className="account-heading">
        <div><div className="eyebrow">حسابي</div><h1>أهلاً، {user.name}</h1></div>
        <div className="account-tools">
          {user.role === 'admin' && <Link to="/admin" className="account-tool">لوحة التحكم</Link>}
          <button className="account-tool" onClick={() => { logout(); nav('/') }}>{I.out}<span>خروج</span></button>
        </div>
      </header>

      <div className="account-overview">
        <section className="account-rewards" aria-labelledby="rewards-title">
          <div className="account-rewards-heading">
            <div><h2 id="rewards-title">نقاطي</h2><p>رصيدك الحالي</p></div>
            <div className="account-points"><strong>{user.points}</strong><span>نقطة</span></div>
          </div>
          <div className="account-progress-copy">باقي <strong>{s.redeemPoints - progress}</strong> نقطة للمكافأة التالية</div>
          <div className="account-progress" role="progressbar" aria-label="التقدم للمكافأة التالية" aria-valuemin={0} aria-valuemax={s.redeemPoints} aria-valuenow={progress}>
            <span style={{ width: `${(progress / s.redeemPoints) * 100}%` }} />
          </div>
          <div className="account-reward-value"><span>كل {s.redeemPoints} نقطة تمنحك</span><strong>{money(s.redeemValue)}</strong></div>
          <Link to="/" className="account-order-now">اطلب الآن</Link>
        </section>



        {/* قسم أمان الحساب وتغيير كلمة المرور */}
        <section className="account-orders account-security" aria-labelledby="security-title">
          <div className="account-section-heading">
            <div>
              <h2 id="security-title">أمان الحساب وكلمة المرور 🔒</h2>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 0' }}>
                رقم الجوال: <span dir="ltr" style={{ fontWeight: 600 }}>{user.phone}</span>
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => { setShowPassModal(!showPassModal); setPassErr(''); setPassSuccess('') }}
            >
              {showPassModal ? 'إلغاء' : '🔑 تعديل كلمة المرور'}
            </button>
          </div>

          {showPassModal && (
            <form onSubmit={handleUpdatePassword} className="form panel" style={{ marginTop: 12, padding: 16 }}>
              <div>
                <label>كلمة المرور الحالية</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={passData.current}
                  onChange={(e) => setPassData({ ...passData, current: e.target.value })}
                />
              </div>

              <div>
                <label>كلمة المرور الجديدة</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={passData.next}
                  onChange={(e) => setPassData({ ...passData, next: e.target.value })}
                />
              </div>

              <div>
                <label>تأكيد كلمة المرور الجديدة</label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={passData.confirm}
                  onChange={(e) => setPassData({ ...passData, confirm: e.target.value })}
                />
              </div>

              {passErr && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>{passErr}</div>}
              {passSuccess && <div style={{ color: 'var(--green)', fontSize: 13, background: 'rgba(46, 204, 113, 0.1)', padding: '8px 12px', borderRadius: 8 }}>{passSuccess}</div>}

              <button className="btn btn-gold" type="submit" disabled={passLoading} style={{ marginTop: 6, justifyContent: 'center' }}>
                {passLoading ? 'جاري التحديث...' : 'حفظ كلمة المرور الجديدة ✓'}
              </button>
            </form>
          )}
        </section>

        <section className="account-orders" id="orders" aria-labelledby="orders-title">
          <div className="account-section-heading">
            <div>
              <h2 id="orders-title">طلباتي القائمة 🛵</h2>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 0' }}>
                تابع تجهيز طلباتك الحالية واستلامها لحظة بلحظة
              </p>
            </div>
            <span>{activeOrders.length} طلب قائم</span>
          </div>

          {activeOrders.length === 0 ? (
            <div className="account-orders-empty">
              <span aria-hidden="true">☕</span>
              <div><strong>{mine.length ? 'لا توجد طلبات قائمة حالياً' : 'لم تطلب بعد'}</strong><p>{mine.length ? 'طلباتك السابقة محفوظة في الأرشيف أدناه.' : 'ابدأ بتجربة قهوتك المفضلة.'}</p></div>
              <Link to="/" className="btn btn-ghost">اطلب الآن</Link>
            </div>
          ) : (
            <ul className="account-active-orders">
              {activeOrders.map((o) => (
                <CustomerOrderCard key={o.id} o={o} whatsappNumber={s.whatsapp} />
              ))}
            </ul>
          )}
        </section>
        <section className="account-orders account-archive" id="order-archive" aria-labelledby="archive-title">
          <div className="account-section-heading">
            <div><h2 id="archive-title">أرشيف الطلبات</h2><p>طلباتك المكتملة والملغاة، اضغط على الطلب لعرض تفاصيله</p></div>
            <span>{archivedOrders.length} طلب سابق</span>
          </div>
          {archivedOrders.length ? (
            <>
              <ul className="account-archive-list">{archivedOrders.slice(0, archiveLimit).map((order) => <ArchivedOrder key={order.id} order={order} />)}</ul>
              {archivedOrders.length > archiveLimit && <button type="button" className="btn btn-ghost archive-load-more" onClick={() => setArchiveLimit((limit) => limit + 8)}>عرض طلبات أقدم ({archivedOrders.length - archiveLimit})</button>}
            </>
          ) : <p className="archive-empty">ستظهر طلباتك هنا بعد اكتمالها أو إلغائها.</p>}
        </section>
      </div>
    </div>
  )
}

/* ---------------- صفحة تتبع الطلب المباشرة (Live Order Tracking) ---------------- */
export function OrderTracking() {
  const { id } = useParams()
  const { db, user } = useStore()

  const o = db.orders.find((x) => x.id === id || String(x.no) === id)

  // البحث عن جميع طلبات هذا العميل لتمكينه من التبديل بينها ومتابعتها إذا كان لديه أكثر من طلب
  let savedLocalOrderIds = []
  try {
    savedLocalOrderIds = JSON.parse(localStorage.getItem('kifaf.customer_order_ids') || '[]')
  } catch {}

  const myOrders = db.orders.filter((x) => {
    if (x.id === o?.id || String(x.no) === id) return true
    if (user && (x.customerId === user.id || (user.phone && x.phone === user.phone))) return true
    if (savedLocalOrderIds.includes(x.id)) return true
    return false
  }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))

  const myActiveOrders = myOrders.filter(isActiveOrder)
  const branchCoords = db.deliverySettings?.branchCoords || DEFAULT_BRANCH_COORDS

  if (!o) {
    return (
      <div className="container kifaf-page-container" style={{ padding: '60px 0', textAlign: 'center' }}>
        <div className="panel" style={{ maxWidth: 480, margin: '0 auto', textAlign: 'center' }}>
          <h2>الطلب غير موجود</h2>
          <p style={{ color: 'var(--muted)', margin: '14px 0 24px' }}>تأكد من رقم الطلب أو تصفح طلباتك السابقة من حسابك</p>
          <div className="actions missing-order-actions">
            <Link to="/account" className="btn btn-gold">الذهاب إلى حسابي</Link>
            <Link to="/" className="btn btn-ghost">الصفحة الرئيسية</Link>
          </div>
        </div>
      </div>
    )
  }

  const isDelivery = o.type === 'delivery'
  const isCancelled = o.status === 'ملغي'

  const steps = [
    { key: 'جديد', label: 'تم استلام الطلب', desc: 'استلمنا طلبك وبانتظار بدء التجهيز', icon: I.clock },
    { key: 'قيد التحضير', label: 'جاري التحضير', desc: 'الباريستا يجهز مشروباتك وحلاك بعناية ☕', icon: I.cup },
    {
      key: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام',
      label: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام',
      desc: isDelivery ? 'كابتن التوصيل في طريقه إليك الآن 🛵' : 'طلبك جاهز ولذيذ، تفضل باستلامه من الفرع 🛍',
      icon: isDelivery ? I.truck : I.sparkles,
    },
    { key: 'مكتمل', label: 'تم التسليم', desc: 'بالعافية عليك! تم إكمال الطلب بنجاح ✨', icon: I.check },
  ]

  let activeIdx = 0
  if (o.status === 'قيد التحضير') activeIdx = 1
  else if (o.status === 'جاهز للاستلام' || o.status === 'خرج للتوصيل' || o.status === 'جاهز') activeIdx = 2
  else if (o.status === 'مكتمل') activeIdx = 3

  const progressPercent = isCancelled ? 0 : Math.round((activeIdx / (steps.length - 1)) * 100)

  const paymentLabels = {
    apple_pay: ' Apple Pay',
    card: '💳 بطاقة مدى / ائتمانية',
    cash: '💵 الدفع عند الاستلام',
  }

  const typeLabels = {
    pickup: 'استلام من الفرع',
    delivery: 'توصيل للموقع',
    dinein: 'داخل المقهى',
  }

  const waSupportText = encodeURIComponent(`مرحباً كفاف، استفسر بخصوص طلبي #${o.no}`)

  return (
    <div className="container kifaf-page-container order-track-page">
      {/* شريط التبديل بين طلبات العميل إذا كان لديه أكثر من طلب نشط */}
      {myActiveOrders.length > 0 && (myActiveOrders.length > 1 || !isActiveOrder(o)) && (
        <div className="multi-order-switcher-box">
          <div className="multi-order-switcher-header">
            <div className="multi-order-switcher-title">
              <span className="live-dot" />
              <strong>
                طلباتك القائمة ({myActiveOrders.length})
              </strong>
            </div>
            <Link to="/account#orders" className="multi-order-view-all">
              عرض جميع الطلبات في حسابي ←
            </Link>
          </div>
          <div className="multi-order-tabs-scroll">
            {myActiveOrders.map((ao) => {
              const isSelected = ao.id === o.id
              return (
                <Link
                  key={ao.id}
                  to={`/order/${ao.id}`}
                  className={`multi-order-tab ${isSelected ? 'active' : ''}`}
                >
                  <span className="tab-order-num">طلب #{ao.no}</span>
                  <span className={`pill s-${ao.status?.split(' ')[0]} tab-order-status`}>
                    {ao.status}
                  </span>
                  {isSelected && <span className="tab-active-indicator">المعروض حالياً ✓</span>}
                </Link>
              )
            })}
          </div>
        </div>
      )}

      {/* رأس صفحة التتبع */}
      <div className="order-track-header">
        <div className="order-track-title-wrap">
          <div className="eyebrow">متابعة مسار الطلب</div>
          <h1>طلب رقم <bdi>#{o.no}</bdi></h1>
          <p className="order-track-time">
            تم الطلب في {new Date(o.createdAt).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })}
            {' • '}
            {typeLabels[o.type] || o.type}
          </p>
        </div>
        <div className="order-live-badge-wrap">
          {!isCancelled ? (
            <div className="live-pulse-badge">
              <span className="live-dot" />
              <span>متابعة حية ومباشرة</span>
            </div>
          ) : (
            <span className="pill s-ملغي">تم إلغاء الطلب</span>
          )}
        </div>
      </div>

      {/* شريط تقدم مراحل الطلب المباشر */}
      <div className="order-stepper-card">
        {isCancelled ? (
          <div className="order-cancelled-notice">
            <span style={{ fontSize: 24 }}>⚠️</span>
            <div>
              <h3>تم إلغاء هذا الطلب</h3>
              <p>إذا كان لديك أي استفسار يمكنك التواصل مع إدارة المقهى عبر الواتساب.</p>
            </div>
          </div>
        ) : (
          <div className="order-stepper-inner">
            <div className="stepper-track-bar">
              <div className="stepper-track-fill" style={{ width: `${progressPercent}%` }} />
            </div>

            <div className="stepper-nodes">
              {steps.map((s, idx) => {
                const isPassed = idx < activeIdx
                const isCurrent = idx === activeIdx
                return (
                  <div
                    key={s.key}
                    className={`stepper-node ${isPassed ? 'passed' : ''} ${isCurrent ? 'current' : ''}`}
                  >
                    <div className="stepper-node-circle">
                      {isPassed ? I.check : s.icon}
                    </div>
                    <div className="stepper-node-label">{s.label}</div>
                    <div className="stepper-node-desc">{s.desc}</div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* بطاقة موقع استلام الفرع (إذا كان استلام) أو موقع التوصيل المحدد (إذا كان توصيل) */}
      {!isCancelled && (
        o.type === 'pickup' ? (
          <div className="order-location-showcase-card pickup">
            <div className="location-showcase-header">
              <div className="location-showcase-icon">🏪</div>
              <div>
                <h3>موقع استلام طلبك من الفرع</h3>
                <p>تفضل بزيارتنا لاستلام طلبك عندما تصبح الحالة «جاهز للاستلام» ☕</p>
              </div>
            </div>

            <div className="location-showcase-body">
              <div className="location-info-row">
                <span className="info-label">اسم الفرع:</span>
                <strong className="info-value">{branchCoords.name || 'كفاف — فرع جازان'}</strong>
              </div>
              <div className="location-info-row">
                <span className="info-label">ساعات العمل:</span>
                <span className="info-value">{db.settings?.hours || 'يومياً 6:00 ص - 2:00 ص'}</span>
              </div>
              {db.settings?.phone && (
                <div className="location-info-row">
                  <span className="info-label">هاتف الفرع:</span>
                  <span className="info-value" dir="ltr">{db.settings.phone}</span>
                </div>
              )}
            </div>

            <div className="location-showcase-footer">
              <a
                href={`https://maps.google.com/?q=${branchCoords.lat},${branchCoords.lng}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-gold"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}
              >
                <span>🗺️</span>
                <span>الاتجاهات إلى الفرع</span>
                <span>↗</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="order-location-showcase-card delivery">
            <div className="location-showcase-header">
              <div className="location-showcase-icon">🛵</div>
              <div>
                <h3>موقع توصيل الطلب</h3>
                <p>عنوان التوصيل المحدد لكابتن كفاف</p>
              </div>
            </div>

            <div className="location-showcase-body">
              <div className="location-info-row">
                <span className="info-label">العنوان:</span>
                <strong className="info-value">{o.address || 'موقع العميل المحدد على الخريطة'}</strong>
              </div>
            </div>

            <div className="location-showcase-footer">
              <a
                href={o.mapLink || (o.deliveryLocation ? `https://maps.google.com/?q=${o.deliveryLocation.lat},${o.deliveryLocation.lng}` : `https://maps.google.com/?q=16.9555,42.5445`)}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}
              >
                <span>🗺️</span>
                <span>عرض موقع التوصيل في Google Maps</span>
                <span>↗</span>
              </a>
            </div>
          </div>
        )
      )}

      {/* تفاصيل الطلب والفاتورة */}
      <div className="order-track-grid">
        {/* قائمة الأصناف المطلوبة */}
        <div className="panel order-items-panel">
          <h3>أصناف الطلب ({o.items.reduce((acc, i) => acc + i.qty, 0)})</h3>
          <div className="order-items-list">
            {o.items.map((i, idx) => (
              <div className="order-item-row" key={idx}>
                {i.img && <img src={i.img} alt={i.name} className="order-item-thumb" />}
                <div className="order-item-info">
                  <strong>{i.name}</strong>
                  <span className="order-item-qty">{i.qty} × {money(i.price)}</span>
                </div>
                <div className="order-item-sum">{money(i.price * i.qty)}</div>
              </div>
            ))}
          </div>
          {o.note && (
            <div className="order-note-box">
              <strong>ملاحظاتك للباريستا:</strong>
              <p>{o.note}</p>
            </div>
          )}
        </div>

        {/* ملخص الدفع والنقاط */}
        <div className="panel order-summary-panel">
          <h3>ملخص الفاتورة</h3>
          <div className="order-summary-rows">
            <div className="sum"><span>المجموع الفرعي</span><span>{money(o.subtotal)}</span></div>
            {o.discount > 0 && <div className="sum discount"><span>خصم الكوبون</span><span>-{money(o.discount)}</span></div>}
            {o.pointsDiscount > 0 && <div className="sum discount"><span>خصم النقاط ({o.pointsUsed} نقطة)</span><span>-{money(o.pointsDiscount)}</span></div>}
            {o.deliveryFee > 0 && <div className="sum"><span>رسوم التوصيل</span><span>{money(o.deliveryFee)}</span></div>}
            <div className="sum total"><span>المبلغ المدفوع</span><span>{money(o.total)}</span></div>
          </div>

          <div className="order-meta-badges">
            <div className="meta-badge">
              <span className="meta-badge-title">طريقة الدفع:</span>
              <strong>{paymentLabels[o.paymentMethod] || ' Apple Pay'}</strong>
            </div>
            <div className="meta-badge">
              <span className="meta-badge-title">المستلم:</span>
              <strong>{o.name} ({o.phone})</strong>
            </div>
          </div>

          {/* بطاقة مكافأة النقاط */}
          <div className="points-reward-card">
            <div className="points-reward-icon">{I.sparkles}</div>
            <div>
              <strong>+ {o.pointsEarned} نقطة ولاء مكتسبة</strong>
              <p>تمت إضافتها لرصيدك بنجاح فور إتمام الدفع ✨</p>
            </div>
          </div>

          {/* أزرار الإجراءات السريعة */}
          <div className="order-actions-row">
            <a
              href={`https://wa.me/${db.settings.whatsapp}?text=${waSupportText}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-wa btn-sm"
              style={{ flex: 1, justifyContent: 'center' }}
            >
              {I.wa} مساعدة بشأن الطلب
            </a>
            <Link to="/account" className="btn btn-ghost btn-sm" style={{ flex: 1, justifyContent: 'center' }}>
              طلباتي وحسابي
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
