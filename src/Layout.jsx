import { useState, useEffect, useRef } from 'react'
import { NavLink, Outlet, Link, useNavigate, useLocation } from 'react-router-dom'
import { useStore } from './store.jsx'
import { I } from './components/icons.jsx'
import {
  getOrderStatusNotification,
  sendCustomerNotification,
} from './utils/notifications.js'
import { isActiveOrder } from './utils/orderStatus.js'
import { normalizeWhatsappNumber } from './utils/paymentMethods.js'
import { CartDrawer } from './components/CartDrawer.jsx'
import { FloatingActiveOrderBar } from './components/FloatingActiveOrderBar.jsx'
import { ForceChangePasswordModal } from './components/ForceChangePasswordModal.jsx'
import { InAppPushNotificationToast } from './components/InAppPushNotificationToast.jsx'

const CURRENT_YEAR = new Date().getFullYear()

function NavActiveDrop() {
  return (
    <svg
      className="bottom-nav-drop"
      viewBox="0 0 96 54"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d="M0,0 C15,0 19,14 21,26 C23,43 34,52 48,52 C62,52 73,43 75,26 C77,14 81,0 96,0 Z" />
    </svg>
  )
}

export function Logo() {
  return (
    <Link to="/" className="brand-header-center">
      <div className="brand-logo-group">
        <img src="/logo.svg" alt="كفاف" className="brand-svg-logo" />
        <span className="brand-tagline" dir="ltr">✧ mini cafe ✧</span>
      </div>
    </Link>
  )
}

export function FloralBackground() {
  return (
    <div className="floral-bg" aria-hidden="true">
      <div className="flower-petal f-bottom-left" />
    </div>
  )
}

export default function Layout() {
  const { db, user, cartCount, cartOpen, setCartOpen, toast, notify } = useStore()
  const location = useLocation()
  const nav = useNavigate()
  const [inAppNotif, setInAppNotif] = useState(null)

  // الاستماع لحدث الإشعار الداخلي لعرض شريط التنبيه اللحظي أعلى الشاشة
  useEffect(() => {
    const handleNotifEvent = (e) => {
      setInAppNotif(e.detail)
      setTimeout(() => setInAppNotif(null), 6500)
    }

    window.addEventListener('kifaf:notification', handleNotifEvent)
    return () => {
      window.removeEventListener('kifaf:notification', handleNotifEvent)
    }
  }, [])

  // مراقبة فورية لتحديث حالة طلبات العميل وإرسال الإشعارات الصوتية والنظامية
  const prevCustomerOrdersRef = useRef({})
  const isInitialWatcherMount = useRef(true)

  useEffect(() => {
    const customerOrders = db.orders.filter((o) => {
      const isCustomerMatch = user && (o.customerId === user.id || (!o.customerId && Boolean(user.phone) && o.phone === user.phone))
      const isRecentSession = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('last_active_order_id') === o.id
      return isCustomerMatch || isRecentSession
    })

    if (isInitialWatcherMount.current) {
      isInitialWatcherMount.current = false
      const map = {}
      customerOrders.forEach((o) => { map[o.id] = o.status })
      prevCustomerOrdersRef.current = map
      return
    }

    customerOrders.forEach((o) => {
      const prevStatus = prevCustomerOrdersRef.current[o.id]
      if (prevStatus && prevStatus !== o.status) {
        // حالة الطلب تغيرت! إرسال إشعار للعميل
        const notifData = getOrderStatusNotification(o, o.status)
        if (notifData) {
          sendCustomerNotification(notifData)
          notify(`${notifData.title} — ${notifData.body}`)
        }
      }
      prevCustomerOrdersRef.current[o.id] = o.status
    })
  }, [db.orders, user, notify])

  const isTrackingPage = location.pathname.startsWith('/order') || location.pathname.startsWith('/track')

  // استرجاع كافة الطلبات النشطة للعميل (لم تكتمل ولم تُلغَ)
  let savedLocalOrderIds = []
  try {
    savedLocalOrderIds = JSON.parse(sessionStorage.getItem('kifaf.customer_order_ids') || '[]')
    if (!Array.isArray(savedLocalOrderIds)) savedLocalOrderIds = []
  } catch {}

  const activeOrders = !isTrackingPage ? db.orders.filter((o) => {
    const isCustomerMatch = user && (o.customerId === user.id || (!o.customerId && Boolean(user.phone) && o.phone === user.phone))
    const isRecentSession = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('last_active_order_id') === o.id
    const isSavedLocal = savedLocalOrderIds.includes(o.id)
    return (isCustomerMatch || isRecentSession || isSavedLocal) && isActiveOrder(o)
  }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) : []

  const waDigits = normalizeWhatsappNumber(db.settings?.whatsapp, '966559457945')

  return (
    <div className="site-wrapper">
      <FloralBackground />
      <header className="brand-banner-header">
        <div className="brand-banner-inner">
          {/* Right side: (empty or subtle spacer for perfect centering) */}
          <div className="banner-side-spacer">
            {user?.role === 'admin' && (
              <Link to="/admin" className="banner-admin-link">لوحة التحكم</Link>
            )}
          </div>

          {/* Center: Exact Logo */}
          <Logo />

        </div>
      </header>

      <main className="main-content"><Outlet /></main>

      <footer className="footer kifaf-footer">
        <div className="container footer-content-wrap">
          <div className="footer-meta-line">
            <span className="footer-title">كِفاف (Kifaf)</span>
            <span className="footer-dot">•</span>
            <span className="footer-sub">{db.settings.hours}</span>
          </div>

          <div className="footer-contact-line" aria-label="بيانات التواصل والعنوان">
            <a
              href="tel:+966559457945"
              className="footer-link-btn"
              dir="ltr"
            >
              0559457945
            </a>
            <span className="footer-sep">•</span>
            <a
              href={`https://wa.me/${waDigits}`}
              target="_blank"
              rel="noreferrer"
              className="footer-link-btn"
            >
              واتساب
            </a>
            <span className="footer-sep">•</span>
            <a href="mailto:kifaf.cafe@gmail.com" className="footer-link-btn" dir="ltr">
              kifaf.cafe@gmail.com
            </a>
            <span className="footer-sep">•</span>
            <span className="footer-sub">جازان - حي الشاطئ</span>
          </div>

          <div className="footer-kyc-line" aria-label="بيانات التوثيق والضريبة">
            <span className="footer-sub">وثيقة العمل الحر: FL-912154638</span>
            <span className="footer-sep">•</span>
            <span className="footer-sub">غير خاضع لضريبة القيمة المضافة</span>
          </div>

          <div className="footer-legal-links" aria-label="روابط السياسات القانونية">
            <Link to="/refund-policy" className="footer-link-btn">
              سياسة الاسترجاع والإلغاء
            </Link>
            <span className="footer-sep">•</span>
            <Link to="/shipping-policy" className="footer-link-btn">
              سياسة الشحن والتوصيل
            </Link>
            <span className="footer-sep">•</span>
            <Link to="/terms" className="footer-link-btn">
              الشروط والأحكام
            </Link>
            <span className="footer-sep">•</span>
            <Link to="/privacy-policy" className="footer-link-btn">
              سياسة الخصوصية
            </Link>
          </div>

          <div className="footer-copy-line">
            <span className="footer-copy">جميع الحقوق محفوظة © {CURRENT_YEAR} {db.settings.name}</span>
          </div>
        </div>
      </footer>

      {/* شريط تتبع الطلب النشط العائم أسفل الشاشة (يدعم طلبات متعددة) */}
      {activeOrders.length > 0 && !['/account'].includes(location.pathname) && !/^\/(order|track)\//.test(location.pathname) && <FloatingActiveOrderBar orders={activeOrders} />}

      <nav className="bottom-nav" aria-label="التنقل السفلي">
        <NavLink
          to="/"
          end
          className={({ isActive }) => (!cartOpen && isActive ? 'active' : '')}
          onClick={() => setCartOpen(false)}
          aria-label="الرئيسية"
          title="الرئيسية"
        >
          <NavActiveDrop />
          <span className="bottom-nav-ico" aria-hidden="true">{I.home}</span>
        </NavLink>
        <Link
          to="/account#orders"
          className={!cartOpen && location.pathname === '/account' && location.hash === '#orders' ? 'active' : ''}
          aria-current={!cartOpen && location.pathname === '/account' && location.hash === '#orders' ? 'page' : undefined}
          onClick={() => setCartOpen(false)}
          aria-label="طلباتي"
          title="طلباتي"
        >
          <NavActiveDrop />
          <span className="bottom-nav-ico" aria-hidden="true">{I.list}</span>
        </Link>
        <NavLink
          to="/account"
          className={({ isActive }) => (!cartOpen && isActive && location.hash !== '#orders' ? 'active' : '')}
          onClick={() => setCartOpen(false)}
          aria-label={user ? 'حسابي' : 'تسجيل الدخول'}
          title={user ? 'حسابي' : 'تسجيل الدخول'}
        >
          <NavActiveDrop />
          <span className="bottom-nav-ico" aria-hidden="true">{I.user}</span>
        </NavLink>
        <button
          type="button"
          id="open-cart"
          className={`bottom-cart-btn${cartOpen ? ' active' : ''}`}
          onClick={() => setCartOpen((open) => !open)}
          aria-label={cartCount ? `السلة، ${cartCount} منتجات` : 'السلة'}
          title="السلة"
        >
          <NavActiveDrop />
          <span className="bottom-nav-ico bottom-cart-icon" aria-hidden="true">
            {I.cart}
            {cartCount > 0 && <span className="bottom-cart-badge">{cartCount}</span>}
          </span>
        </button>
        {user?.role === 'admin' && (
          <NavLink
            to="/admin"
            className={({ isActive }) => (!cartOpen && isActive ? 'active' : '')}
            onClick={() => setCartOpen(false)}
            aria-label="الإدارة"
            title="الإدارة"
          >
            <NavActiveDrop />
            <span className="bottom-nav-ico" aria-hidden="true">{I.gear}</span>
          </NavLink>
        )}
      </nav>
      {cartOpen && <CartDrawer />}
      {user?.needsPasswordChange && <ForceChangePasswordModal user={user} />}
      {toast && <div className="toast" key={toast.id} role="status">{toast.msg}</div>}


      {/* كرت الإشعار المنزلق التفاعلي الفاخر عند إرسال أي تنبيه */}
      {inAppNotif && (
        <InAppPushNotificationToast
          notif={inAppNotif}
          onClose={() => setInAppNotif(null)}
          onClick={(n) => {
            if (n.url && n.url !== '/' && /^\/(?!\/)/.test(n.url)) nav(n.url)
          }}
        />
      )}
    </div>
  )
}
