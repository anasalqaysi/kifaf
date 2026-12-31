import { useState, useEffect, useRef } from 'react'
import { NavLink, Navigate, Routes, Route, Link, useNavigate } from 'react-router-dom'
import { useStore, money } from './store.jsx'
import { playOrderChime, unlockAudio, getOrderChime, setOrderChime } from './utils/audio.js'
import { I } from './components/icons.jsx'
import { Logo } from './Layout.jsx'
import { ORDER_CHIMES } from './utils/chimePresets.js'
import { useOverlay } from './components/useOverlay.js'
import {
  getPaymentMethodLabel,
  isManualCoordinationPayment,
  buildAdminPaymentWhatsAppUrl,
} from './utils/paymentMethods.js'
import { Dashboard } from './admin/Dashboard.jsx'
import { Products } from './admin/Products.jsx'
import { Inventory } from './admin/Inventory.jsx'
import { Orders } from './admin/Orders.jsx'
import { Customers } from './admin/Customers.jsx'
import { Coupons } from './admin/Coupons.jsx'
import { Settings } from './admin/Settings.jsx'
import { DeliveryZonesManager } from './admin/DeliveryZonesManager.jsx'

const NAV = [
  ['', 'لوحة المعلومات', I.chart],
  ['products', 'المنتجات والمنيو', I.bean],
  ['inventory', 'المخزون والمكونات', I.box],
  ['orders', 'الطلبات', I.list],
  ['delivery-zones', 'نطاقات وخريطة التوصيل', I.map],
  ['customers', 'العملاء', I.users],
  ['coupons', 'الكوبونات', I.tag],
  ['settings', 'الإعدادات', I.gear],
]

const HamburgerIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="3" y1="6" x2="21" y2="6" />
    <line x1="3" y1="12" x2="21" y2="12" />
    <line x1="3" y1="18" x2="21" y2="18" />
  </svg>
)

export default function Admin() {
  const { isAdmin, ordersLoaded, logout, toast, db, setOrderStatus, notify } = useStore()
  const navigate = useNavigate()
  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem('kifaf.admin_sound') !== 'false')
  const [chime, setChime] = useState(getOrderChime)
  const [newOrderAlert, setNewOrderAlert] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useOverlay(() => setMenuOpen(false), menuOpen)
  useEffect(() => {
    const wideScreen = window.matchMedia('(min-width: 1400px)')
    const closeOnWideScreen = (event) => { if (event.matches) setMenuOpen(false) }
    wideScreen.addEventListener('change', closeOnWideScreen)
    return () => wideScreen.removeEventListener('change', closeOnWideScreen)
  }, [])
  const prevOrderIdsRef = useRef(new Set(db.orders.map((o) => o.id)))
  const isInitialMount = useRef(true)

  const newOrders = db.orders.filter((o) => o.status === 'جديد').length

  const toggleSound = (enabled) => {
    setSoundEnabled(enabled)
    localStorage.setItem('kifaf.admin_sound', String(enabled))
    if (enabled) {
      unlockAudio()
      playOrderChime(undefined, { preview: true })
      notify('تم تفعيل جرس تنبيه الطلبات الجديدة')
    } else {
      notify('تم كتم صوت التنبيه')
    }
  }

  const handleTestSound = () => {
    unlockAudio()
    notify(playOrderChime(chime, { preview: true }) ? 'تم تشغيل معاينة الجرس' : 'تعذر تشغيل الصوت على هذا الجهاز')
  }

  const changeChime = (id) => {
    const selected = setOrderChime(id)
    setChime(selected)
    unlockAudio()
    playOrderChime(selected, { preview: true })
  }

  // الكشف عن وصول طلب جديد فورياً وتشغيل الجرس التنبيهي للكاشير والباريستا
  useEffect(() => {
    if (!isAdmin || !ordersLoaded) {
      isInitialMount.current = true
      prevOrderIdsRef.current = new Set(db.orders.map((o) => o.id))
      return
    }
    if (isInitialMount.current) {
      isInitialMount.current = false
      prevOrderIdsRef.current = new Set(db.orders.map((o) => o.id))
      return
    }

    const currentIds = new Set(db.orders.map((o) => o.id))
    const incoming = db.orders.filter((o) => !prevOrderIdsRef.current.has(o.id) && o.status === 'جديد')

    if (incoming.length > 0) {
      const latest = incoming[0]
      setNewOrderAlert(latest)
      if (soundEnabled) {
        unlockAudio()
        playOrderChime()
      }
    }

    prevOrderIdsRef.current = currentIds
  }, [db.orders, soundEnabled, isAdmin, ordersLoaded])

  if (!isAdmin) return <Navigate to="/account" replace />

  return (
    <div className="admin admin-body">
      {/* خلفية معتمة تظهر عند فتح القائمة بالآيباد والجوال */}
      {menuOpen && <div className="admin-drawer-overlay" onClick={() => setMenuOpen(false)} />}

      <aside ref={menuRef} id="admin-menu" tabIndex={-1} aria-label="أقسام الإدارة" className={`side ${menuOpen ? 'open' : ''}`}>
        <div className="side-drawer-header">
          <Logo />
          <button
            type="button"
            className="side-close-btn"
            onClick={() => setMenuOpen(false)}
            aria-label="إغلاق القائمة"
            title="إغلاق القائمة"
          >
            ✕
          </button>
        </div>

        {/* أداة التحكم بتنبيهات وجرس الطلبات للكاشير والباريستا */}
        <div className="admin-sound-widget">
          <div className="admin-sound-widget-row">
            <span className="sound-label">جرس التنبيه</span>
            <button
              type="button"
              className={`sound-switch-btn ${soundEnabled ? 'on' : 'off'}`}
              onClick={() => toggleSound(!soundEnabled)}
              aria-label={soundEnabled ? 'كتم صوت الطلبات' : 'تشغيل صوت الطلبات'}
              title={soundEnabled ? 'كتم الصوت' : 'تشغيل الصوت'}
            >
              {soundEnabled ? I.volume : I.volumeOff}<span>{soundEnabled ?'مفعّل' : 'مكتوم'}</span>
            </button>
          </div>
          <label className="sound-choice" htmlFor="order-chime">
            <span>صوت الطلبات</span>
            <select id="order-chime" value={chime} onChange={(e) => changeChime(e.target.value)}>
              {ORDER_CHIMES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
          <button
            type="button"
            className="sound-test-link"
            onClick={handleTestSound}
          >
            تجربة رنين الجرس
          </button>
        </div>

        {NAV.map(([to, t, ic]) => (
          <NavLink
            key={to}
            to={`/admin/${to}`}
            end={to === ''}
            className={({ isActive }) => (isActive ? 'active' : '')}
            onClick={() => setMenuOpen(false)}
          >
            {ic}{t}{to === 'orders' && newOrders > 0 && <span className="pill s-جديد" style={{ marginRight: 'auto' }}>{newOrders}</span>}
          </NavLink>
        ))}
        <div className="sep" />
        <Link to="/" onClick={() => setMenuOpen(false)}>{I.home}الموقع</Link>
        <a href="#" onClick={(e) => { e.preventDefault(); setMenuOpen(false); logout() }}>{I.out}تسجيل الخروج</a>
      </aside>

      <div className="amain">
        {/* شريط رأس متجاوب للآيباد والجوال مع زر الخطوط الثلاثة لفتح القائمة وتوفير مساحة العمل */}
        <div className="admin-tablet-bar">
          <button
            type="button"
            className="admin-hamburger-btn"
            onClick={() => setMenuOpen(true)}
            aria-label="فتح القائمة الجانبية"
            aria-expanded={menuOpen}
            aria-controls="admin-menu"
            title="القائمة"
          >
            <HamburgerIcon />
            {newOrders > 0 && <span className="admin-menu-badge">{newOrders}</span>}
          </button>

          <div className="admin-tablet-brand">
            <strong>لوحة التحكم</strong>
            <span className="admin-badge-kifaf">كفاف</span>
          </div>

          <div className="admin-tablet-actions">
            <button
              type="button"
              className={`sound-switch-btn ${soundEnabled ? 'on' : 'off'}`}
              onClick={() => toggleSound(!soundEnabled)}
              aria-label={soundEnabled ? 'كتم صوت الطلبات' : 'تشغيل صوت الطلبات'}
              title={soundEnabled ? 'كتم الصوت' : 'تشغيل الصوت'}
              style={{ fontSize: 12, padding: '5px 10px' }}
            >
              {soundEnabled ? I.volume : I.volumeOff}
            </button>
          </div>
        </div>
        {/* بنر إشعار فوري عند وصول طلب جديد */}
        <nav className="admin-work-nav" aria-label="الوصول السريع للإدارة">
          <NavLink to="/admin/orders">{I.list}<span>الطلبات</span>{newOrders > 0 && <span className="admin-work-count">{newOrders}</span>}</NavLink>
          <NavLink to="/admin/inventory">{I.box}<span>المخزون</span></NavLink>
          <NavLink to="/admin/products">{I.bean}<span>المنتجات</span></NavLink>
        </nav>
        {newOrderAlert && (
          <div className="admin-new-order-banner" role="alert">
            <div className="banner-bell">{I.bell}</div>
            <div className="banner-content">
              <div className="banner-title">
                <strong>وصل طلب جديد</strong>
                <span className="banner-order-no">#{newOrderAlert.no}</span>
                <span className="banner-order-type">
                  {{ pickup: 'استلام من الفرع', delivery: 'توصيل' }[newOrderAlert.type] || 'استلام'}
                </span>
              </div>
              <div className="banner-details">
                <span>العميل: <b>{newOrderAlert.name}</b></span>
                <span className="banner-detail-sep">•</span>
                <span>المبلغ: <b style={{ color: 'var(--gold-2)' }}>{money(newOrderAlert.total)}</b></span>
                <span className="banner-detail-sep">•</span>
                <span>الدفع: <b>{getPaymentMethodLabel(newOrderAlert.paymentMethod, newOrderAlert.type)}</b></span>
                <span className="banner-detail-sep">•</span>
                <span className="banner-items-list">
                  {newOrderAlert.items.map((i) => `${i.name} × ${i.qty}`).join('، ')}
                </span>
                {newOrderAlert.type === 'delivery' && (newOrderAlert.mapLink || newOrderAlert.deliveryLocation) && (
                  <a
                    href={newOrderAlert.mapLink || `https://maps.google.com/?q=${newOrderAlert.deliveryLocation.lat},${newOrderAlert.deliveryLocation.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      background: '#1a73e8',
                      color: '#ffffff',
                      padding: '3px 8px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      marginRight: 6,
                    }}
                    title="فتح موقع العميل مباشرة في خرائط قوقل"
                  >
                    موقع التوصيل في Google Maps
                  </a>
                )}
              </div>
            </div>
            <div className="banner-actions">
              {isManualCoordinationPayment(newOrderAlert.paymentMethod) && (
                <a
                  className="btn btn-wa btn-sm"
                  target="_blank"
                  rel="noreferrer"
                  href={buildAdminPaymentWhatsAppUrl({
                    order: newOrderAlert,
                    paymentSettings: db.paymentSettings,
                    mode: 'bank',
                  })}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, textDecoration: 'none' }}
                >
                  {I.wa}
                  <span>إرسال الحساب البنكي</span>
                </a>
              )}
              <button
                type="button"
                className="btn btn-gold btn-sm"
                onClick={async () => {
                  if (await setOrderStatus(newOrderAlert.id, 'قيد التحضير')) {
                    notify(`تم بدء تحضير طلب #${newOrderAlert.no} `)
                    setNewOrderAlert(null)
                  }
                }}
              >
                بدء التحضير
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setNewOrderAlert(null)
                  navigate('/admin/orders')
                }}
              >
                عرض كل الطلبات
              </button>
              <button
                type="button"
                className="banner-close-btn"
                aria-label="إغلاق تنبيه الطلب"
                onClick={() => setNewOrderAlert(null)}
                title="إغلاق التنبيه"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="products" element={<Products />} />
          <Route path="inventory" element={<Inventory />} />
          <Route path="orders" element={<Orders />} />
          <Route path="delivery-zones" element={<DeliveryZonesManager />} />
          <Route path="customers" element={<Customers />} />
          <Route path="coupons" element={<Coupons />} />
          <Route
            path="settings"
            element={<Settings key={`${db.settings?.whatsapp || ''}-${db.paymentSettings?.checkoutMode || ''}-${db.paymentSettings?.iban || ''}-${db.paymentSettings?.updatedAt || ''}`} />}
          />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </div>
      {toast && <div className="toast" role="status" key={toast.id}>{toast.msg}</div>}
    </div>
  )
}
