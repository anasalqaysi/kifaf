import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore, money, isValidSaudiPhone, formatSaudiPhone, normalizeDigits } from './store.jsx'
import { I } from './icons.jsx'
import {
  getCustomerNotifSettings,
  saveCustomerNotifSettings,
  isNotificationSupported,
  getNotificationPermission,
  requestCustomerNotificationPermission,
  sendCustomerNotification,
} from './notifications.js'
import { playCustomerChime } from './audio.js'
import { isSupabaseConfigured } from './supabase.js'
import { DEFAULT_BRANCH_COORDS } from './deliveryZones.js'


export function ProductCard({ p }) {
  const { addToCart, getProductAvailability } = useStore()
  const avail = getProductAvailability ? getProductAvailability(p) : { available: (p.stock || 0) > 0, maxServings: p.stock || 0 }
  const out = !avail.available
  return (
    <article className="kifaf-card">
      <div className="kifaf-card-img-wrap">
        <img src={p.img} alt={p.name} loading="lazy" />
        {out && <span className="kifaf-out-badge">نفدت الكمية</span>}
      </div>
      <div className="kifaf-card-bottom">
        <div className="kifaf-sparkles-wrap" aria-hidden="true">
          {I.sparkles}
        </div>
        <button
          className="kifaf-add-btn"
          disabled={out}
          onClick={() => addToCart(p)}
          aria-label={out ? `نفدت كمية ${p.name}` : `إضافة ${p.name} للسلة`}
        >
          {!out && <span className="kifaf-add-symbol" aria-hidden="true">+</span>}
          {out ? 'غير متوفر' : 'أضف للسلة'}
          <span className="kifaf-card-price">{money(p.price)}</span>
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
      <section className="kifaf-cards-grid">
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

/* ---------------- قسم تفضيلات وإعدادات الإشعارات للعميل ---------------- */
export function CustomerNotificationPreferences() {
  const { notify } = useStore()
  const [settings, setSettings] = useState(getCustomerNotifSettings)
  const [permission, setPermission] = useState(getNotificationPermission)

  const handleToggleEnabled = async (val) => {
    const updated = { ...settings, enabled: val }
    setSettings(updated)
    saveCustomerNotifSettings(updated)

    if (val) {
      if (isNotificationSupported() && permission === 'default') {
        const p = await requestCustomerNotificationPermission()
        setPermission(p)
      }
      sendCustomerNotification({
        title: 'كفاف | تم تفعيل الإشعارات 🔔',
        body: 'سنقوم بتنبيهك فوراً بصوت وإشعار عند تحديث وتجهيز طلباتك.',
      })
      notify('تم تفعيل إشعارات الطلب بنجاح 🔔')
    } else {
      notify('تم إلغاء تفعيل الإشعارات 🔕')
    }
  }

  const handleToggleSound = (val) => {
    const updated = { ...settings, sound: val }
    setSettings(updated)
    saveCustomerNotifSettings(updated)
    if (val) {
      playCustomerChime()
      notify('تم تفعيل صوت التنبيه 🔊')
    } else {
      notify('تم كتم صوت التنبيه 🔇')
    }
  }

  const handleTestNotification = async () => {
    if (isNotificationSupported() && permission === 'default') {
      const p = await requestCustomerNotificationPermission()
      setPermission(p)
    }
    sendCustomerNotification({
      title: 'كفاف | تجربة الإشعار ☕',
      body: 'هذا نموذج لتنبيه جاهزية قهوتك، كل شيء يعمل بصورة ممتازة!',
    })
    notify('🔔 تم إرسال إشعار تجريبي بنجاح')
  }

  return (
    <section className="account-notif-section" aria-labelledby="notif-title">
      <div className="account-section-heading">
        <div>
          <h2 id="notif-title">إعدادات الإشعارات والتنبيهات 🔔</h2>
          <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
            تحكّم في استلام تنبيهات جاهزية طلباتك على جهازك، مع إمكانية الإلغاء في أي وقت.
          </p>
        </div>
      </div>

      <div className="notif-cards-list">
        <div className="notif-setting-row">
          <div>
            <strong>تنبيهات حالة الطلب</strong>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              إرسال إشعار فوري عند بدء التحضير وعندما تصبح قهوتك جاهزة للاستلام
            </div>
          </div>
          <button
            type="button"
            className={`switch ${settings.enabled ? 'on' : ''}`}
            onClick={() => handleToggleEnabled(!settings.enabled)}
            role="switch"
            aria-checked={settings.enabled}
          />
        </div>

        <div className="notif-setting-row">
          <div>
            <strong>صوت التنبيه</strong>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              تشغيل نغمة لطيفة ومريحة عند اكتمال تجهيز طلبك
            </div>
          </div>
          <button
            type="button"
            className={`switch ${settings.sound ? 'on' : ''}`}
            onClick={() => handleToggleSound(!settings.sound)}
            role="switch"
            aria-checked={settings.sound}
            disabled={!settings.enabled}
          />
        </div>

        <div className="notif-status-bar">
          <div className="notif-status-indicator">
            <span
              className="notif-status-dot"
              style={{
                background: !settings.enabled
                  ? '#9ca3af'
                  : permission === 'granted'
                  ? '#25d366'
                  : '#f59e0b',
              }}
            />
            <span style={{ fontSize: 13 }}>
              الحالة:{' '}
              <b>
                {!settings.enabled
                  ? 'الإشعارات متوقفة بناءً على رغبتك'
                  : permission === 'granted'
                  ? 'مفعّلة وتعمل بنجاح في جهازك ✓'
                  : permission === 'denied'
                  ? 'محظورة من المتصفح (يمكنك السماح بها من قفل الأمان بجانب الرابط)'
                  : 'جاهزة للعمل'}
              </b>
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-gold btn-sm"
              onClick={handleTestNotification}
              disabled={!settings.enabled}
            >
              🔔 إرسال إشعار تجريبي الآن
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('kifaf:show_prompt'))
                notify('تم فتح نافذة طلب الإشعارات العربية')
              }}
            >
              🔁 إظهار نافذة طلب الإشعار (البانر العربي)
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

export function CustomerNotificationsInbox() {
  const { db, user } = useStore()
  if (!user) return null

  const myNotifs = (db.notifications || []).filter((n) => {
    if (n.targetType === 'all') return true
    if (n.customerId && user.id && String(n.customerId) === String(user.id)) return true
    if (n.customerPhone && user.phone) {
      const cleanA = String(n.customerPhone).replace(/\D/g, '')
      const cleanB = String(user.phone).replace(/\D/g, '')
      if (cleanA.endsWith(cleanB) || cleanB.endsWith(cleanA)) return true
    }
    return false
  })

  return (
    <section className="account-orders" aria-labelledby="inbox-title" style={{ marginTop: 16 }}>
      <div className="account-section-heading">
        <div>
          <h2 id="inbox-title">صندوق الرسائل والتنبيهات 📬</h2>
          <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 0' }}>
            رسائل كفاف الموجهة لك شخصياً والإعلانات العامة
          </p>
        </div>
        <span style={{ background: 'var(--bg-2)', padding: '3px 12px', borderRadius: 12, fontSize: 12, color: 'var(--gold-2)', fontWeight: 600 }}>
          {myNotifs.length} {myNotifs.length === 1 ? 'رسالة' : 'رسائل'}
        </span>
      </div>

      {myNotifs.length === 0 ? (
        <div className="empty" style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
          لا توجد رسائل أو تنبيهات واردة حالياً. ستظهر هنا أي رسائل وإشعارات خاصة يرسلها لك مقهى كفاف ☕
        </div>
      ) : (
        <ul className="customer-inbox-list" style={{ listStyle: 'none', padding: 0, margin: '14px 0 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {myNotifs.map((n) => {
            const isDirect = n.targetType !== 'all'
            const dateStr = n.createdAt
              ? new Date(n.createdAt).toLocaleDateString('ar-SA', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : ''

            return (
              <li
                key={n.id}
                className="customer-inbox-item"
                style={{
                  background: isDirect ? 'linear-gradient(135deg, rgba(214,167,106,0.08) 0%, rgba(20,18,17,0.85) 100%)' : 'var(--bg-2)',
                  border: isDirect ? '1px solid rgba(214,167,106,0.3)' : '1px solid var(--line)',
                  borderRadius: 14,
                  padding: '14px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        fontSize: 11,
                        padding: '2px 8px',
                        borderRadius: 20,
                        fontWeight: 600,
                        background: isDirect ? 'rgba(214,167,106,0.18)' : 'rgba(255,255,255,0.08)',
                        color: isDirect ? 'var(--gold-2)' : 'var(--cream)',
                      }}
                    >
                      {isDirect ? '🌟 إشعار خاص لك' : '📢 إشعار عام للكل'}
                    </span>
                    <strong style={{ fontSize: 14, color: 'var(--cream)' }}>{n.title}</strong>
                  </div>
                  {dateStr && (
                    <span style={{ fontSize: 11.5, color: 'var(--muted)' }} dir="rtl">
                      {dateStr}
                    </span>
                  )}
                </div>

                <p style={{ margin: 0, fontSize: 13, color: 'var(--cream)', opacity: 0.9, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                  {n.body}
                </p>

                {n.url && (
                  <div style={{ marginTop: 2, display: 'flex', justifyContent: 'flex-start' }}>
                    <Link
                      to={n.url}
                      className="btn btn-ghost btn-sm"
                      style={{ fontSize: 12, padding: '4px 10px', height: 'auto', color: 'var(--gold-2)' }}
                    >
                      🔗 الانتقال إلى الرابط المرفق
                    </Link>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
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
                fontSize: 11,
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
                      fontSize: 11,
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
        <div style={{ margin: '12px 0 16px', padding: '10px 14px', background: 'rgba(239, 68, 68, 0.1)', borderRadius: 10, color: '#fca5a5', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span>⚠️</span>
          <span>تم إلغاء هذا الطلب. يمكنك طلب منتجات جديدة في أي وقت.</span>
        </div>
      )}

      {/* تفاصيل الأصناف والعنوان والمبلغ */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, fontSize: 13, borderTop: '1px solid var(--line, #eee)', paddingTop: 12 }}>
        <div>
          <div style={{ color: 'var(--muted, #8e8076)', fontSize: 11, marginBottom: 4 }}>الأصناف المطلوبة:</div>
          <div style={{ fontWeight: 500, color: 'var(--cream, #eadbc8)' }}>
            {Array.isArray(o.items) && o.items.length > 0
              ? o.items.map((i) => `${i.name} × ${i.qty}`).join('، ')
              : 'تفاصيل الأصناف'}
          </div>
          {o.address && isDelivery && (
            <div style={{ fontSize: 11, color: 'var(--muted, #8e8076)', marginTop: 4 }}>
              📍 {o.address}
            </div>
          )}
          {isDelivery && (o.mapLink || o.deliveryLocation) && (
            <div style={{ marginTop: 4 }}>
              <a
                href={o.mapLink || `https://maps.google.com/?q=${o.deliveryLocation.lat},${o.deliveryLocation.lng}`}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 11, color: '#1f8a4c', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}
              >
                🗺️ موقع التوصيل على Google Maps ↗
              </a>
            </div>
          )}
          {!isDelivery && (
            <div style={{ marginTop: 6, padding: '6px 10px', background: 'rgba(214,167,106,0.1)', borderRadius: 8, border: '1px solid rgba(214,167,106,0.25)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--gold-2, #d6a76a)', fontWeight: 600 }}>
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
                  fontSize: 11,
                  color: 'var(--cream, #eadbc8)',
                  marginTop: 4,
                  textDecoration: 'none',
                  background: 'rgba(214,167,106,0.2)',
                  padding: '3px 8px',
                  borderRadius: 6,
                  fontWeight: 600,
                }}
              >
                🗺️ فتح موقع الفرع في Google Maps (للاستلام) ↗
              </a>
            </div>
          )}
        </div>

        <div>
          <div style={{ color: 'var(--muted, #8e8076)', fontSize: 11, marginBottom: 4 }}>الإجمالي والدفع:</div>
          <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--gold-2, #d6a76a)' }}>
            {money(o.total)}
          </div>
          <div style={{ fontSize: 11, color: 'var(--muted, #8e8076)', marginTop: 2 }}>
            {{ apple_pay: 'Apple Pay', card: 'بطاقة مدى/ائتمان', cash: 'عند الاستلام' }[o.paymentMethod] || 'مدفوع'}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', justifyContent: 'flex-end' }}>
          {whatsappNumber && (
            <a
              href={`https://wa.me/${whatsappNumber}?text=${waText}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-xs"
              style={{ padding: '6px 12px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              💬 مساعدة الباريستا
            </a>
          )}
          <Link
            to={`/order/${o.id}`}
            className="btn btn-gold btn-xs"
            style={{ padding: '6px 14px', fontSize: 11 }}
          >
            تتبع الطلب ↗
          </Link>
        </div>
      </div>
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

  // حالة تحديث كلمة المرور من إعدادات الحساب
  const [showPassModal, setShowPassModal] = useState(false)
  const [passData, setPassData] = useState({ current: '', next: '', confirm: '' })
  const [passErr, setPassErr] = useState('')
  const [passSuccess, setPassSuccess] = useState('')
  const [passLoading, setPassLoading] = useState(false)

  const handleUpdatePassword = (e) => {
    e.preventDefault()
    setPassErr('')
    setPassSuccess('')
    if (!passData.current) {
      setPassErr('يرجى إدخال كلمة المرور الحالية')
      return
    }
    if (!passData.next || passData.next.length < 4) {
      setPassErr('كلمة المرور الجديدة يجب ألا تقل عن 4 خانات')
      return
    }
    if (passData.next !== passData.confirm) {
      setPassErr('كلمتا المرور غير متطابقتين')
      return
    }
    setPassLoading(true)
    const errorMsg = updateCustomerPassword({
      customerId: user.id,
      currentPass: passData.current,
      newPass: passData.next,
      isForced: false,
    })
    setPassLoading(false)
    if (errorMsg) {
      setPassErr(errorMsg)
    } else {
      setPassSuccess('تم تحديث كلمة المرور بنجاح وحفظها بحسابك ✓')
      setPassData({ current: '', next: '', confirm: '' })
      setTimeout(() => {
        setShowPassModal(false)
        setPassSuccess('')
      }, 2200)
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
      <div className="container" style={{ maxWidth: 480 }}>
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
              <small style={{ color: 'var(--muted)', fontSize: 11, marginTop: 4, display: 'block' }}>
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

        {/* صندوق رسائل وتنبيهات كفاف الموجهة للعميل أو العامة */}
        <CustomerNotificationsInbox />

        {/* قسم تفضيلات وإلغاء الإشعارات للعميل */}
        <CustomerNotificationPreferences />

        {/* قسم أمان الحساب وتغيير كلمة المرور */}
        <section className="account-orders" style={{ marginTop: 16 }}>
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

        <section className="account-orders" aria-labelledby="orders-title" style={{ marginTop: 20 }}>
          <div className="account-section-heading">
            <div>
              <h2 id="orders-title">طلباتي ومتابعة المسار 🛵</h2>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 0' }}>
                تتبع حالة كل طلب على حدة لحظة بلحظة
              </p>
            </div>
            <span>{mine.length} طلب</span>
          </div>

          {mine.length === 0 ? (
            <div className="empty">لا توجد طلبات بعد. ابدأ بتجربة قهوتك المفضلة!</div>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {mine.map((o) => (
                <CustomerOrderCard key={o.id} o={o} whatsappNumber={s.whatsapp} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

/* ---------------- صفحة تتبع الطلب المباشرة (Live Order Tracking) ---------------- */
export function OrderTracking() {
  const { id } = useParams()
  const { db, user, notify } = useStore()
  const [notifSettings, setNotifSettings] = useState(getCustomerNotifSettings)
  const [permission, setPermission] = useState(getNotificationPermission)

  const o = db.orders.find((x) => x.id === id || String(x.no) === id)

  // البحث عن جميع طلبات هذا العميل لتمكينه من التبديل بينها ومتابعتها إذا كان لديه أكثر من طلب
  let savedLocalOrderIds = []
  try {
    savedLocalOrderIds = JSON.parse(localStorage.getItem('kifaf.customer_order_ids') || '[]')
  } catch {}

  const myOrders = db.orders.filter((x) => {
    if (x.id === o?.id || String(x.no) === id) return true
    if (user && (x.customerId === user.id || (user.phone && x.phone === user.phone))) return true
    if (o?.phone && x.phone === o.phone) return true
    if (savedLocalOrderIds.includes(x.id)) return true
    return false
  }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))

  const myActiveOrders = myOrders.filter((x) => x.status !== 'مكتمل' && x.status !== 'ملغي')
  const branchCoords = db.deliverySettings?.branchCoords || DEFAULT_BRANCH_COORDS

  const handleToggleTrackingNotifs = async () => {
    const nextState = !notifSettings.enabled
    const updated = { ...notifSettings, enabled: nextState }
    setNotifSettings(updated)
    saveCustomerNotifSettings(updated)

    if (nextState) {
      if (isNotificationSupported() && permission === 'default') {
        const p = await requestCustomerNotificationPermission()
        setPermission(p)
      }
      sendCustomerNotification({
        title: 'كفاف | تم تفعيل الإشعارات 🔔',
        body: `سنقوم بإشعارك فور تجهيز طلبك #${o?.no || ''} ☕`,
        url: o ? `/order/${o.id}` : '/',
      })
      notify('تم تفعيل إشعارات الطلب بنجاح 🔔')
    } else {
      notify('تم إلغاء الإشعارات لهذا الطلب 🔕')
    }
  }

  if (!o) {
    return (
      <div className="container kifaf-page-container" style={{ padding: '60px 0', textAlign: 'center' }}>
        <div className="panel" style={{ maxWidth: 480, margin: '0 auto', textAlign: 'center' }}>
          <h2>الطلب غير موجود</h2>
          <p style={{ color: 'var(--muted)', margin: '14px 0 24px' }}>تأكد من رقم الطلب أو تصفح طلباتك السابقة من حسابك</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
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
      {myOrders.length > 1 && (
        <div className="multi-order-switcher-box">
          <div className="multi-order-switcher-header">
            <div className="multi-order-switcher-title">
              <span className="live-dot" />
              <strong>
                لديك {myOrders.length} طلبات مسجلة
                {myActiveOrders.length > 1 ? ` (منها ${myActiveOrders.length} قيد المتابعة الحية 🔔)` : ''}:
              </strong>
            </div>
            <Link to="/account" className="multi-order-view-all">
              عرض جميع الطلبات في حسابي ←
            </Link>
          </div>
          <div className="multi-order-tabs-scroll">
            {myOrders.slice(0, 8).map((ao) => {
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
                <span>فتح موقع الفرع في Google Maps (للوصول والاستلام)</span>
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

      {/* بطاقة التحكم في استلام الإشعارات والتنبيهات لهذا الطلب */}
      {!isCancelled && o.status !== 'مكتمل' && (
        <div className="order-notif-control-banner">
          <div className="order-notif-control-content">
            <span className="order-notif-bell-icon">
              {notifSettings.enabled ? '🔔' : '🔕'}
            </span>
            <div>
              <strong>
                {notifSettings.enabled
                  ? 'إشعارات الطلب مفعلة على جهازك'
                  : 'تم إيقاف إشعارات هذا الطلب'}
              </strong>
              <p>
                {notifSettings.enabled
                  ? 'سنقوم بتنبيهك فوراً بنغمة لطيفة وإشعار على شاشتك عند تجهيز قهوتك ☕'
                  : 'لن تستلم تنبيهات من المتصفح عند تجهيز الطلب، ويمكنك تفعيلها بأي لحظة.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${notifSettings.enabled ? 'btn-ghost' : 'btn-gold'}`}
            onClick={handleToggleTrackingNotifs}
          >
            {notifSettings.enabled ? 'إلغاء الإشعارات 🔕' : 'تفعيل الإشعارات 🔔'}
          </button>
        </div>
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
