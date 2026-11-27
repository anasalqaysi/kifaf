import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore, money, ADMIN_PHONES } from './store.jsx'
import { isValidSaudiPhone, formatSaudiPhone, normalizeDigits } from './phoneUtils.js'
import { I } from './icons.jsx'
import { DEFAULT_BRANCH_COORDS } from './deliveryZones.js'
import { isActiveOrder } from './orderStatus.js'
import {
  getPaymentMethodLabel,
  isManualCoordinationPayment,
  buildCustomerPaymentWhatsAppUrl,
  normalizeWhatsappNumber,
} from './paymentMethods.js'


export function ProductCard({ p }) {
  const { addToCart, getProductAvailability } = useStore()
  const avail = getProductAvailability ? getProductAvailability(p) : { available: (p.stock || 0) > 0, maxServings: p.stock || 0 }
  const out = !p.isPreview && !avail.available
  return (
    <article className="kifaf-card">
      <div className="kifaf-card-img-wrap">
        {p.previewArt ? (
          <div className={`kifaf-preview-art ${p.previewArt}`} role="img" aria-label={p.name}>
            <span aria-hidden="true">{p.previewEmoji}</span>
          </div>
        ) : <img src={p.img} alt={p.name} loading="lazy" />}
        {out && <span className="kifaf-out-badge">نفدت الكمية</span>}
      </div>
      <div className="kifaf-card-bottom">
        <h2 className="kifaf-card-title">{p.name}</h2>
        {p.desc && <p className="kifaf-card-desc">{p.desc}</p>}
        <div className="kifaf-card-price">{money(p.price)}</div>
        <button
          className={`kifaf-add-btn${p.isPreview ? ' preview-only' : ''}`}
          disabled={out || p.isPreview}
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

  const categoryName = (product) => {
    const category = (db.categories || []).find((c) => String(c.id) === String(product.cat))
    return category?.name || ''
  }

  const productKind = (product) => {
    const name = `${product.name || ''} ${categoryName(product)}`.toLocaleLowerCase('ar')
    if (/ماتشا|matcha/.test(name)) return 'matcha'
    if (/حلا|حلى|حلويات|كيك|كعك|كرواسون|كوكي|براوني|تشيزكيك|وافل|تارت|دونات|سينابون|dessert|sweet/.test(name)) return 'sweets'
    if (/قهوة|coffee|v60|اسبريسو|إسبريسو|امريكانو|أمريكانو|كابتشينو|لاتيه|موكا|كولد برو|فلات وايت|كورتادو/.test(name)) return 'coffee'
    return null
  }

  const previewCatalog = [
    {
      kind: 'coffee', target: 4,
      products: [
        { id: 'preview-coffee-spanish', name: 'سبانش لاتيه', desc: 'إسبريسو مع حليب مبخر ولمسة حلاوة متوازنة.', price: 23, img: '/img/hot.jpg' },
        { id: 'preview-coffee-americano', name: 'أمريكانو مثلج', desc: 'إسبريسو بطابع غني يقدم باردًا ومنعشًا.', price: 18, img: '/img/v60.jpg' },
        { id: 'preview-coffee-flatwhite', name: 'فلات وايت', desc: 'قهوة مركزة مع طبقة حليب ناعمة.', price: 21, img: '/img/hot.jpg' },
        { id: 'preview-coffee-coldbrew', name: 'كولد برو', desc: 'قهوة منقوعة على البارد بطعم هادئ.', price: 22, img: '/img/v60.jpg' },
      ],
    },
    {
      kind: 'matcha', target: 4,
      products: [
        { id: 'preview-matcha-strawberry', name: 'ماتشا فراولة', desc: 'ماتشا يابانية مع حليب وفراولة.', price: 27, img: '/img/matcha.jpg' },
        { id: 'preview-matcha-vanilla', name: 'ماتشا فانيلا', desc: 'ماتشا ناعمة مع لمسة فانيلا خفيفة.', price: 26, img: '/img/matcha.jpg' },
        { id: 'preview-matcha-cloud', name: 'ماتشا كلاود', desc: 'ماتشا باردة تعلوها رغوة حليب مخملية.', price: 28, img: '/img/matcha.jpg' },
        { id: 'preview-matcha-coconut', name: 'ماتشا جوز الهند', desc: 'ماتشا باردة مع حليب جوز الهند.', price: 28, img: '/img/matcha.jpg' },
      ],
    },
    {
      kind: 'sweets', target: 3,
      products: [
        { id: 'preview-sweet-cookie', name: 'كوكيز شوكولاتة', desc: 'كوكيز طريّة بقطع الشوكولاتة.', price: 14, previewArt: 'preview-cookie-art', previewEmoji: '🍪' },
        { id: 'preview-sweet-cheesecake', name: 'تشيزكيك فستق', desc: 'تشيزكيك كريمي مع طبقة فستق.', price: 22, previewArt: 'preview-cake-art', previewEmoji: '🍰' },
        { id: 'preview-sweet-croissant', name: 'كرواسون لوتس', desc: 'كرواسون هش بحشوة كريمة اللوتس.', price: 18, previewArt: 'preview-croissant-art', previewEmoji: '🥐' },
      ],
    },
  ]

  const demoItems = import.meta.env.DEV
    ? previewCatalog.flatMap((group) => {
        const existingCount = items.filter((product) => productKind(product) === group.kind).length
        return group.products
          .slice(0, Math.max(0, group.target - existingCount))
          .map((product) => ({ ...product, cat: 'iced', stock: 10, active: true, isPreview: true }))
      })
    : []
  const displayItems = [...items, ...demoItems]

  const featuredGroups = [
    { id: 'coffee', title: 'القهوة' },
    { id: 'matcha', title: 'الماتشا' },
    { id: 'sweets', title: 'الحلا' },
  ]
  const assigned = new Set()
  const groups = featuredGroups
    .map((group) => {
      const products = displayItems.filter((product) => productKind(product) === group.id)
      products.forEach((product) => assigned.add(product.id))
      return { ...group, products }
    })
    .filter((group) => group.products.length > 0)

  const categoryGroups = (db.categories || [])
    .map((category) => ({
      id: `category-${category.id}`,
      title: category.name,
      products: displayItems.filter((product) => String(product.cat) === String(category.id) && !assigned.has(product.id)),
    }))
    .filter((group) => group.products.length > 0)

  categoryGroups.forEach((group) => group.products.forEach((product) => assigned.add(product.id)))
  const uncategorized = displayItems.filter((product) => !assigned.has(product.id))
  if (uncategorized.length) categoryGroups.push({ id: 'category-other', title: 'أصناف متنوعة', products: uncategorized })
  groups.push(...categoryGroups)

  return (
    <div className="kifaf-page-container">
      <header className="menu-intro">
        <span className="menu-kicker">قائمة كفاف</span>
        <h1 className="menu-heading" id="menu-heading">اختَر مزاجك</h1>
        <p>قهوة، ماتشا، وحلا… أشياء طيبة لكل وقت.</p>
      </header>

      {groups.length > 1 && (
        <nav className="menu-category-nav" aria-label="أقسام القائمة">
          {groups.map((group) => (
            <a key={group.id} href={`#${group.id}`}>
              <span>{group.title}</span>
              <span className="menu-category-count">{group.products.length}</span>
            </a>
          ))}
        </nav>
      )}

      {displayItems.length === 0 && <div className="panel empty"><h2>المنيو قيد التحديث</h2><p>نجهّز لك خياراتنا. تفضل بزيارتنا قريبًا.</p></div>}

      {groups.map((group) => (
        <section className="menu-category-section" id={group.id} key={group.id} aria-labelledby={`${group.id}-heading`}>
          <div className="menu-category-heading">
            <div>
              <span className="menu-section-kicker">من قائمة كفاف</span>
              <h2 id={`${group.id}-heading`}>{group.title}</h2>
            </div>
            <span className="menu-section-count">
              {group.products.length === 1 ? 'صنف واحد' : group.products.length === 2 ? 'صنفان' : `${group.products.length} أصناف`}
            </span>
          </div>
          <div className="kifaf-cards-grid">
            {group.products.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
        </section>
      ))}
    </div>
  )
}

/** المنيو هو الصفحة الرئيسية */
export const Menu = Home




function CustomerOrderCard({ o, whatsappNumber }) {
  const { db } = useStore()
  const branchCoords = db.deliverySettings?.branchCoords || DEFAULT_BRANCH_COORDS
  const isDelivery = o.type === 'delivery'
  const isCancelled = o.status === 'ملغي'
  const isCompleted = o.status === 'مكتمل'

  const steps = [
    { key: 'جديد', label: 'تم الاستلام', icon: I.clock },
    { key: 'قيد التحضير', label: 'جاري التحضير', icon: I.cup },
    { key: isDelivery ?'خرج للتوصيل' : 'جاهز للاستلام', label: isDelivery ?'خرج للتوصيل' : 'جاهز للاستلام', icon: isDelivery ? I.truck : I.bag },
    { key: 'مكتمل', label: 'تم التسليم', icon: I.check },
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
              {isDelivery ?'توصيل للموقع' : 'استلام من الفرع'}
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
                      color: isPastOrCurrent ? 'var(--brand-cream, #eadbc8)' : 'var(--muted, #999)',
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
          {I.alert}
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
              {o.address}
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
                موقع التوصيل على Google Maps ↗
              </a>
            </div>
          )}
          {!isDelivery && (
            <div style={{ marginTop: 6, padding: '6px 10px', background: 'rgba(214,167,106,0.1)', borderRadius: 8, border: '1px solid rgba(214,167,106,0.25)' }}>
              <div style={{ fontSize: 12, color: 'var(--gold-2, #d6a76a)', fontWeight: 600 }}>
                استلام من الفرع: {branchCoords.name || 'كفاف — فرع جازان'}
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
                الاتجاهات إلى الفرع ↗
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
            {getPaymentMethodLabel(o.paymentMethod, o.type)}
          </div>
        </div>

        <div className="customer-order-actions">
          {isManualCoordinationPayment(o.paymentMethod) && o.status === 'جديد' ? (
            <a
              href={buildCustomerPaymentWhatsAppUrl({ order: o, cafeWhatsapp: whatsappNumber })}
              target="_blank"
              rel="noreferrer"
              className="btn btn-wa btn-xs"
              style={{ padding: '6px 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              {I.wa} إتمام الدفع
            </a>
          ) : whatsappNumber && (
            <a
              href={`https://wa.me/${whatsappNumber}?text=${waText}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-xs"
              style={{ padding: '6px 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              مساعدة الباريستا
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
  const type = { pickup: 'استلام من الفرع', delivery: 'توصيل' }[order.type] || 'استلام من الفرع'
  const date = order.createdAt ? new Date(order.createdAt).toLocaleDateString('ar-SA', {
    year: 'numeric', month: 'short', day: 'numeric',
  }) : ''
  const payment = getPaymentMethodLabel(order.paymentMethod, order.type)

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

export function ResetPasswordPage() {
  const { confirmEmailPasswordReset } = useStore()
  const nav = useNavigate()
  const [email, setEmail] = useState(() => {
    if (typeof window === 'undefined') return ''
    return new URLSearchParams(window.location.search).get('email') || ''
  })
  const [code, setCode] = useState('')
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [err, setErr] = useState('')
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  const handleReset = async (e) => {
    e.preventDefault()
    setErr('')
    if (!newPass || newPass.length < 4) {
      setErr('كلمة المرور الجديدة يجب ألا تقل عن 4 خانات')
      return
    }
    if (newPass !== confirmPass) {
      setErr('كلمتا المرور غير متطابقتين')
      return
    }
    setLoading(true)
    const errorMsg = await confirmEmailPasswordReset({
      email,
      code,
      newPass,
      viaRecoveryLink: !code.trim(),
    })
    setLoading(false)
    if (errorMsg) {
      setErr(errorMsg)
    } else {
      setSuccess(true)
      setTimeout(() => nav('/account'), 1500)
    }
  }

  return (
    <div className="container auth-page" style={{ maxWidth: 480, padding: '48px 0' }}>
      <div className="page-head" style={{ textAlign: 'center' }}>
        <div className="eyebrow">استعادة الوصول لحسابك</div>
        <h1>تعيين كلمة مرور جديدة</h1>
        <p style={{ color: 'var(--muted)', fontSize: 14 }}>
          أدخل كلمة المرور الجديدة الخاصة بحسابك في مقهى كفاف
        </p>
      </div>

      <form className="panel form" onSubmit={handleReset}>
        <div>
          <label htmlFor="rp-email">البريد الإلكتروني المسجل</label>
          <input
            id="rp-email"
            type="email"
            required
            dir="ltr"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="rp-code">رمز التحقق من الإيميل (اختياري إذا فتحت الصفحة من رابط الرسالة)</label>
          <input
            id="rp-code"
            type="text"
            inputMode="numeric"
            dir="ltr"
            maxLength={10}
            placeholder="أدخل الرمز"
            value={code}
            onChange={(e) => setCode(normalizeDigits(e.target.value).replace(/\D/g, ''))}
            style={{ textAlign: 'center', letterSpacing: 6, fontWeight: 700 }}
          />
        </div>

        <div>
          <label htmlFor="rp-new">كلمة المرور الجديدة</label>
          <input
            id="rp-new"
            type="password"
            required
            placeholder="••••••••"
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="rp-confirm">تأكيد كلمة المرور الجديدة</label>
          <input
            id="rp-confirm"
            type="password"
            required
            placeholder="••••••••"
            value={confirmPass}
            onChange={(e) => setConfirmPass(e.target.value)}
          />
        </div>

        {err && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>{err}</div>}
        {success && (
          <div style={{ padding: '10px 12px', background: 'rgba(31, 138, 76, 0.1)', color: 'var(--green)', borderRadius: 10, textAlign: 'center', fontWeight: 600 }}>
            تم تعيين كلمة المرور الجديدة بنجاح! جاري تحويلك لحسابك...
          </div>
        )}

        <button className="btn btn-gold" type="submit" disabled={loading} style={{ justifyContent: 'center' }}>
          {loading ? 'جاري حفظ كلمة المرور...' : 'حفظ كلمة المرور الجديدة والدخول'}
        </button>

        <Link to="/account" className="btn btn-ghost" style={{ justifyContent: 'center', textAlign: 'center' }}>
          العودة لتسجيل الدخول
        </Link>
      </form>
    </div>
  )
}

export function Account() {
  const {
    db,
    user,
    login,
    logout,
    updateCustomerPassword,
    loginWithGoogle,
    startSignupWithEmailOtp,
    verifySignupEmailOtp,
    requestEmailPasswordReset,
    confirmEmailPasswordReset,
  } = useStore()
  const nav = useNavigate()
  const [mode, setMode] = useState('login') // 'login' | 'signup' | 'verify-signup' | 'forgot' | 'verify-forgot'
  const [f, setF] = useState({ name: '', phone: '', email: '', pass: '' })
  const [otpCode, setOtpCode] = useState('')
  const [resendCooldown, setResendCooldown] = useState(0)
  const [resetData, setResetData] = useState({ newPass: '', confirmPass: '' })
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [archiveLimit, setArchiveLimit] = useState(8)

  useEffect(() => {
    if (resendCooldown <= 0) return
    const timer = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000)
    return () => clearTimeout(timer)
  }, [resendCooldown])

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || loading) return
    setErr('')
    setLoading(true)
    if (mode === 'verify-signup') {
      const clean = formatSaudiPhone(f.phone)
      const res = await startSignupWithEmailOtp({
        name: f.name.trim(),
        phone: clean,
        email: f.email.trim(),
        pass: f.pass,
      })
      if (res?.error) setErr(res.error)
      else setResendCooldown(60)
    } else if (mode === 'verify-forgot') {
      const res = await requestEmailPasswordReset({ emailOrPhone: f.email })
      if (res?.error) setErr(res.error)
      else setResendCooldown(60)
    }
    setLoading(false)
  }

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
      const errorMsg = await updateCustomerPassword({
        customerId: user?.id,
        currentPass: curP,
        newPass: nextP,
        isForced: false,
      })
      if (errorMsg) {
        setPassErr(errorMsg)
      } else {
        setPassSuccess('تم تحديث كلمة المرور بنجاح وحفظها بحسابك')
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

  const handleGoogleLogin = async () => {
    setErr('')
    setLoading(true)
    const errorMsg = await loginWithGoogle('/account')
    setLoading(false)
    if (errorMsg) setErr(errorMsg)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setErr('')

    if (mode === 'login') {
      const idVal = String(f.phone || '').trim()
      if (!idVal) {
        setErr('يرجى إدخال رقم الجوال أو البريد الإلكتروني')
        return
      }
      if (!idVal.includes('@')) {
        const clean = formatSaudiPhone(idVal)
        if (!isValidSaudiPhone(clean)) {
          setErr('يرجى إدخال رقم جوال سعودي يبدأ بـ 05 أو البريد الإلكتروني المسجل')
          return
        }
      }
      setLoading(true)
      const r = await login({ identifier: idVal, pass: f.pass })
      setLoading(false)
      if (r) {
        setErr(r)
      } else {
        const clean = formatSaudiPhone(idVal)
        const loggedUser = db.customers.find(
          (x) => x.phone === clean || (x.email && x.email.toLowerCase() === idVal.toLowerCase())
        )
        if (loggedUser?.role === 'admin' || ADMIN_PHONES.includes(loggedUser?.phone)) {
          nav('/admin')
        } else {
          nav('/')
        }
      }
      return
    }

    if (mode === 'signup') {
      const clean = formatSaudiPhone(f.phone)
      if (!f.name || !f.name.trim()) {
        setErr('يرجى إدخال الاسم الكامل')
        return
      }
      if (!isValidSaudiPhone(clean)) {
        setErr('يرجى إدخال رقم جوال سعودي يبدأ بـ 05 ويتكون من 10 أرقام')
        return
      }
      if (!f.email || !f.email.includes('@')) {
        setErr('يرجى إدخال بريد إلكتروني صحيح لإرسال رمز التحقق')
        return
      }
      if (!f.pass || String(f.pass).length < 4) {
        setErr('كلمة المرور يجب ألا تقل عن 4 خانات')
        return
      }
      setLoading(true)
      const res = await startSignupWithEmailOtp({
        name: f.name.trim(),
        phone: clean,
        email: f.email.trim(),
        pass: f.pass,
      })
      setLoading(false)
      if (res?.error) {
        setErr(res.error)
      } else {
        setOtpCode('')
        setResendCooldown(60)
        setMode('verify-signup')
      }
      return
    }

    if (mode === 'verify-signup') {
      setLoading(true)
      const errorMsg = await verifySignupEmailOtp({ email: f.email, code: otpCode })
      setLoading(false)
      if (errorMsg) setErr(errorMsg)
      else nav('/')
      return
    }

    if (mode === 'forgot') {
      setLoading(true)
      const res = await requestEmailPasswordReset({ emailOrPhone: f.email || f.phone })
      setLoading(false)
      if (res?.error) {
        setErr(res.error)
      } else {
        setF((prev) => ({ ...prev, email: res.email }))
        setOtpCode('')
        setResendCooldown(60)
        setMode('verify-forgot')
      }
      return
    }

    if (mode === 'verify-forgot') {
      if (resetData.newPass !== resetData.confirmPass) {
        setErr('كلمتا المرور غير متطابقتين')
        return
      }
      setLoading(true)
      const errorMsg = await confirmEmailPasswordReset({
        email: f.email,
        code: otpCode,
        newPass: resetData.newPass,
      })
      setLoading(false)
      if (errorMsg) setErr(errorMsg)
      else nav('/')
    }
  }

  if (!user) {
    return (
      <div className="container auth-page" style={{ maxWidth: 480 }}>
        <div className="page-head">
          <div className="eyebrow">حسابي</div>
          <h1>
            {mode === 'login' && 'تسجيل الدخول'}
            {mode === 'signup' && 'حساب جديد'}
            {mode === 'verify-signup' && 'توثيق البريد الإلكتروني'}
            {(mode === 'forgot' || mode === 'verify-forgot') && 'استعادة كلمة المرور'}
          </h1>
        </div>

        <form className="panel form" onSubmit={handleSubmit}>
          {(mode === 'login' || mode === 'signup') && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={loading}
              onClick={handleGoogleLogin}
              style={{
                width: '100%',
                justifyContent: 'center',
                gap: 10,
                border: '1px solid var(--line)',
                background: 'var(--card)',
                color: 'var(--cream)',
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z" />
                <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z" />
                <path fill="#FBBC05" d="M5.3 14.8c-.2-.8-.4-1.8-.4-2.8s.2-2 .4-2.8L1.6 6.4C.6 8.3 0 10.6 0 12s.6 3.7 1.6 5.6l3.7-2.8z" />
                <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 19.9 7.4 23 12 23z" />
              </svg>
              <span>المتابعة السريعة باستخدام Google</span>
            </button>
          )}

          {mode === 'signup' && (
            <>
              <div>
                <label htmlFor="an">الاسم الكامل</label>
                <input id="an" required value={f.name} onChange={set('name')} placeholder="مثال: سارة أحمد" autoFocus />
              </div>

              <div>
                <label htmlFor="ap">رقم الجوال السعودي</label>
                <div className="saudi-phone-input-wrap">
                  <span className="saudi-flag-prefix">+966</span>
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
              </div>

              <div>
                <label htmlFor="ae">البريد الإلكتروني (لإرسال رمز التحقق واستعادة الحساب)</label>
                <input
                  id="ae"
                  type="email"
                  required
                  dir="ltr"
                  placeholder="name@example.com"
                  value={f.email}
                  onChange={set('email')}
                />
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
            </>
          )}

          {mode === 'verify-signup' && (
            <>
              <div style={{ background: 'var(--bg-2)', padding: 16, borderRadius: 14, border: '1px dashed var(--gold-2)', textAlign: 'center' }}>
                <h3 style={{ fontSize: 16, marginBottom: 6 }}>أدخل رمز تفعيل الحساب</h3>
                <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, margin: 0 }}>
                  أرسلنا رمز التحقق إلى بريدك الإلكتروني <strong dir="ltr" style={{ color: 'var(--gold-2)' }}>{f.email}</strong> لضمان صحة البريد وتفعيل حسابك.
                </p>
              </div>
              <div>
                <label htmlFor="signup-otp">رمز التحقق المرسل لبريدك</label>
                <input
                  id="signup-otp"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={10}
                  required
                  placeholder="أدخل الرمز"
                  value={otpCode}
                  onChange={(e) => setOtpCode(normalizeDigits(e.target.value).replace(/\D/g, ''))}
                  style={{ textAlign: 'center', letterSpacing: 6, fontSize: 20, fontWeight: 700 }}
                  autoFocus
                />
              </div>
            </>
          )}

          {mode === 'login' && (
            <>
              <div>
                <label htmlFor="ap">رقم الجوال السعودي أو البريد الإلكتروني</label>
                <input
                  id="ap"
                  required
                  type="text"
                  dir="ltr"
                  placeholder="05XXXXXXXX أو name@example.com"
                  value={f.phone}
                  onChange={(e) => setF({ ...f, phone: normalizeDigits(e.target.value) })}
                />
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
            </>
          )}

          {mode === 'forgot' && (
            <>
              <div style={{ background: 'var(--bg-2)', padding: 14, borderRadius: 12, border: '1px solid var(--line)', textAlign: 'center' }}>
                <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, margin: 0 }}>
                  أدخل بريدك الإلكتروني (أو رقم جوالك المسجل) وسنرسل لك فوراً رمز استعادة كلمة المرور ورابط التعيين المباشر إلى بريدك.
                </p>
              </div>
              <div>
                <label htmlFor="forgot-input">البريد الإلكتروني أو رقم الجوال المسجل</label>
                <input
                  id="forgot-input"
                  type="text"
                  required
                  dir="ltr"
                  placeholder="name@example.com أو 05XXXXXXXX"
                  value={f.email}
                  onChange={(e) => setF({ ...f, email: normalizeDigits(e.target.value) })}
                  autoFocus
                />
              </div>
            </>
          )}

          {mode === 'verify-forgot' && (
            <>
              <div style={{ background: 'var(--bg-2)', padding: 14, borderRadius: 12, border: '1px dashed var(--gold-2)', textAlign: 'center' }}>
                <p style={{ fontSize: 13, color: 'var(--cream)', margin: 0 }}>
                  تم إرسال رمز الاستعادة إلى بريدك: <strong dir="ltr" style={{ color: 'var(--gold-2)' }}>{f.email}</strong>
                </p>
              </div>
              <div>
                <label htmlFor="forgot-otp">رمز الاستعادة المرسل لبريدك</label>
                <input
                  id="forgot-otp"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={10}
                  required
                  placeholder="أدخل الرمز"
                  value={otpCode}
                  onChange={(e) => setOtpCode(normalizeDigits(e.target.value).replace(/\D/g, ''))}
                  style={{ textAlign: 'center', letterSpacing: 6, fontSize: 18, fontWeight: 700 }}
                  autoFocus
                />
              </div>
              <div>
                <label htmlFor="forgot-new-pass">كلمة المرور الجديدة</label>
                <input
                  id="forgot-new-pass"
                  type="password"
                  required
                  placeholder="••••••••"
                  value={resetData.newPass}
                  onChange={(e) => setResetData({ ...resetData, newPass: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="forgot-conf-pass">تأكيد كلمة المرور الجديدة</label>
                <input
                  id="forgot-conf-pass"
                  type="password"
                  required
                  placeholder="••••••••"
                  value={resetData.confirmPass}
                  onChange={(e) => setResetData({ ...resetData, confirmPass: e.target.value })}
                />
              </div>
            </>
          )}

          {err && <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>{err}</div>}

          <button className="btn btn-gold" type="submit" disabled={loading} style={{ justifyContent: 'center' }}>
            {loading
              ? 'جاري المعالجة...'
              : mode === 'login'
                ? 'دخول'
                : mode === 'signup'
                  ? 'إرسال رمز التحقق للبريد (واكسب 20 نقطة)'
                  : mode === 'verify-signup'
                    ? 'تأكيد الرمز وتفعيل الحساب'
                    : mode === 'forgot'
                      ? 'إرسال رمز الاستعادة للبريد الإلكتروني'
                      : 'حفظ كلمة المرور الجديدة والدخول'}
          </button>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', marginTop: 12 }}>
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
                  نسيت كلمة المرور؟ استعدها عبر بريدك الإلكتروني
                </button>
              </>
            ) : (
              <>
                {(mode === 'verify-signup' || mode === 'verify-forgot') && (
                  <button
                    type="button"
                    disabled={loading || resendCooldown > 0}
                    style={{ color: resendCooldown > 0 ? 'var(--muted)' : 'var(--gold-2)', fontSize: 13.5, fontWeight: 600 }}
                    onClick={handleResendOtp}
                  >
                    {resendCooldown > 0 ? `إعادة إرسال الرمز بعد ${resendCooldown} ثانية` : 'لم يصلك الرمز؟ إعادة إرسال رمز جديد'}
                  </button>
                )}
                <button
                  type="button"
                  style={{ color: 'var(--gold-2)', fontSize: 14 }}
                  onClick={() => { setMode(mode === 'verify-signup' ? 'signup' : 'login'); setErr('') }}
                >
                  {mode === 'verify-signup' ? 'تعديل بيانات التسجيل أو البريد' : 'العودة لتسجيل الدخول'}
                </button>
              </>
            )}
          </div>
        </form>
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
              <h2 id="security-title">أمان الحساب وكلمة المرور</h2>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 0' }}>
                رقم الجوال: <span dir="ltr" style={{ fontWeight: 600 }}>{user.phone}</span>
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => { setShowPassModal(!showPassModal); setPassErr(''); setPassSuccess('') }}
            >
              {showPassModal ?'إلغاء' : 'تعديل كلمة المرور'}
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
                {passLoading ?'جاري التحديث...' : 'حفظ كلمة المرور الجديدة'}
              </button>
            </form>
          )}
        </section>

        <section className="account-orders" id="orders" aria-labelledby="orders-title">
          <div className="account-section-heading">
            <div>
              <h2 id="orders-title">طلباتي القائمة</h2>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 0' }}>
                تابع تجهيز طلباتك الحالية واستلامها لحظة بلحظة
              </p>
            </div>
            <span>{activeOrders.length} طلب قائم</span>
          </div>

          {activeOrders.length === 0 ? (
            <div className="account-orders-empty">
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

  // البحث عن جميع طلبات هذا العميل لتمكينه من التبديل بينها ومتابعتها إذا كان لديه أكثر من طلب
  let savedLocalOrderIds = []
  try {
    savedLocalOrderIds = JSON.parse(localStorage.getItem('kifaf.customer_order_ids') || '[]')
  } catch {}

  const isOrderOwnedByCurrentSession = (orderItem) => Boolean(
    orderItem && (
      (user && (orderItem.customerId === user.id || (user.phone && orderItem.phone === user.phone) || user.role === 'admin')) ||
      savedLocalOrderIds.includes(orderItem.id)
    )
  )

  const o = db.orders.find((x) => x.id === id || (String(x.no) === id && isOrderOwnedByCurrentSession(x)))

  const myOrders = db.orders.filter((x) => {
    if (user && (x.customerId === user.id || (user.phone && x.phone === user.phone))) return true
    if (savedLocalOrderIds.includes(x.id)) return true
    return false
  }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))

  const myActiveOrders = myOrders.filter(isActiveOrder)
  const branchCoords = db.deliverySettings?.branchCoords || DEFAULT_BRANCH_COORDS

  const isOwner = isOrderOwnedByCurrentSession(o)
  const displayPhone = o?.phone
    ? (isOwner ? o.phone : '05********')
    : ''
  const displayAddress = isOwner
    ? (o?.address || 'موقع العميل المحدد على الخريطة')
    : (o?.deliveryZone?.name ? `نطاق: ${o.deliveryZone.name} (محمي للخصوصية)` : 'تم حجب العنوان لحماية الخصوصية')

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
  const needsPaymentCoord = !isCancelled && isManualCoordinationPayment(o.paymentMethod) && o.status === 'جديد'

  const steps = [
    {
      key: 'جديد',
      label: 'تم استلام الطلب',
      desc: needsPaymentCoord
        ? 'استلمنا طلبك — بانتظار تنسيق الدفع عبر واتساب لبدء التحضير'
        : 'استلمنا طلبك وبانتظار بدء التجهيز',
      icon: I.clock,
    },
    { key: 'قيد التحضير', label: 'جاري التحضير', desc: 'الباريستا يجهز مشروباتك وحلاك بعناية', icon: I.cup },
    {
      key: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام',
      label: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام',
      desc: isDelivery ?'كابتن التوصيل في طريقه إليك الآن' : 'طلبك جاهز ولذيذ، تفضل باستلامه من الفرع',
      icon: isDelivery ? I.truck : I.bag,
    },
    { key: 'مكتمل', label: 'تم التسليم', desc: 'بالعافية عليك! تم إكمال الطلب بنجاح', icon: I.check },
  ]

  let activeIdx = 0
  if (o.status === 'قيد التحضير') activeIdx = 1
  else if (o.status === 'جاهز للاستلام' || o.status === 'خرج للتوصيل' || o.status === 'جاهز') activeIdx = 2
  else if (o.status === 'مكتمل') activeIdx = 3

  const progressPercent = isCancelled ? 0 : Math.round((activeIdx / (steps.length - 1)) * 100)

  const typeLabels = {
    pickup: 'استلام من الفرع',
    delivery: 'توصيل للموقع',
  }

  const cafeWaPhone = normalizeWhatsappNumber(db.settings?.whatsapp, '966500000000')
  const waSupportText = encodeURIComponent(`مرحباً كفاف، استفسر بخصوص طلبي #${o.no}`)
  const customerPaymentWaUrl = buildCustomerPaymentWhatsAppUrl({
    order: o,
    cafeWhatsapp: cafeWaPhone,
  })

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
                  {isSelected && <span className="tab-active-indicator">المعروض حالياً</span>}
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
            {I.alert}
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

      {/* بطاقة تنسيق الدفع عبر واتساب للطلبات التي تنتظر الحساب البنكي أو رابط الدفع */}
      {needsPaymentCoord && (
        <div
          className="panel"
          style={{
            marginBottom: 20,
            padding: '18px 20px',
            borderRadius: 16,
            border: '1px solid rgba(37, 211, 102, 0.38)',
            background: 'linear-gradient(135deg, rgba(37, 211, 102, 0.11), rgba(214, 167, 106, 0.08))',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ flex: '1 1 280px', minWidth: 0 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#4ade80', marginBottom: 4 }}>
              {I.wa}
              <span>خطوة تأكيد السداد</span>
            </div>
            <h3 style={{ fontSize: 17, margin: '0 0 6px', color: 'var(--cream)' }}>
              تواصل معنا عبر واتساب لاستلام الحساب البنكي أو رابط الدفع
            </h3>
            <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: 0, lineHeight: 1.65 }}>
              وصل طلبك الآن إلى كاشير كفاف! سيتواصل معك فريقنا على جوالك لإرسال بيانات التحويل أو رابط الدفع، أو يمكنك مراسلتنا مباشرة الآن لتسريع بدء التحضير.
            </p>
          </div>
          <a
            href={customerPaymentWaUrl}
            target="_blank"
            rel="noreferrer"
            className="btn btn-wa"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '12px 20px',
              fontWeight: 700,
              fontSize: 14,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            {I.wa}
            <span>مراسلة المقهى لإتمام الدفع</span>
          </a>
        </div>
      )}

      {/* بطاقة موقع استلام الفرع (إذا كان استلام) أو موقع التوصيل المحدد (إذا كان توصيل) */}
      {!isCancelled && (
        o.type === 'pickup' ? (
          <div className="order-location-showcase-card pickup">
            <div className="location-showcase-header">
              <div className="location-showcase-icon">{I.pin}</div>
              <div>
                <h3>موقع استلام طلبك من الفرع</h3>
                <p>تفضل بزيارتنا لاستلام طلبك عندما تصبح الحالة «جاهز للاستلام» </p>
              </div>
            </div>

            <div className="location-showcase-body">
              <div className="location-info-row">
                <span className="info-label">اسم الفرع:</span>
                <strong className="info-value">{branchCoords.name || 'كفاف — فرع جازان'}</strong>
              </div>
              <div className="location-info-row">
                <span className="info-label">ساعات العمل:</span>
                <span className="info-value opening-hours">{db.settings?.hours || 'يومياً 6:00 ص - 2:00 ص'}</span>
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
                {I.map}
                <span>الاتجاهات إلى الفرع</span>
                <span>↗</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="order-location-showcase-card delivery">
            <div className="location-showcase-header">
              <div className="location-showcase-icon">{I.truck}</div>
              <div>
                <h3>موقع توصيل الطلب</h3>
                <p>عنوان التوصيل المحدد لكابتن كفاف</p>
              </div>
            </div>

            <div className="location-showcase-body">
              <div className="location-info-row">
                <span className="info-label">العنوان:</span>
                <strong className="info-value">{displayAddress}</strong>
              </div>
            </div>

            {isOwner && (
              <div className="location-showcase-footer">
                <a
                  href={o.mapLink || (o.deliveryLocation ? `https://maps.google.com/?q=${o.deliveryLocation.lat},${o.deliveryLocation.lng}` : `https://maps.google.com/?q=16.9555,42.5445`)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-ghost"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}
                >
                  {I.map}
                  <span>عرض موقع التوصيل في Google Maps</span>
                  <span>↗</span>
                </a>
              </div>
            )}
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
          {isOwner && o.note && (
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
            <div className="sum total">
              <span>{needsPaymentCoord || (o.paymentMethod === 'cash' && o.status !== 'مكتمل') ? 'الإجمالي المستحق' : 'إجمالي الطلب'}</span>
              <span>{money(o.total)}</span>
            </div>
          </div>

          <div className="order-meta-badges">
            <div className="meta-badge">
              <span className="meta-badge-title">طريقة الدفع:</span>
              <strong>{getPaymentMethodLabel(o.paymentMethod, o.type)}</strong>
            </div>
            <div className="meta-badge">
              <span className="meta-badge-title">المستلم:</span>
              <strong>{isOwner ? o.name : o.name?.split(' ')[0]} ({displayPhone})</strong>
            </div>
          </div>

          {/* بطاقة مكافأة النقاط */}
          <div className="points-reward-card">
            <div className="points-reward-icon">{I.gift}</div>
            <div>
              <strong>+ {o.pointsEarned} نقطة ولاء مكتسبة</strong>
              <p>تمت إضافتها لرصيدك بنجاح فور إتمام الدفع</p>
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
