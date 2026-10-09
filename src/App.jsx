import React, { useEffect } from 'react'
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom'
import { StoreProvider } from './store.jsx'
import Layout, { FloralBackground } from './Layout.jsx'
import Admin from './Admin.jsx'
import { Home, Menu, Reserve, Account, OrderTracking } from './Pages.jsx'

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('Kifaf application error caught:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: 'var(--bg, #1a1415)',
          color: 'var(--cream, #eadbc8)',
          textAlign: 'center',
          direction: 'rtl',
          fontFamily: 'inherit',
        }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>☕</div>
          <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8, color: 'var(--cream, #eadbc8)' }}>
            حدث تحديث طارئ في الواجهة
          </h2>
          <p style={{ fontSize: 14, color: 'var(--muted, #b3a296)', maxWidth: 420, marginBottom: 24 }}>
            بيانات سلتك وطلبك محفوظة بأمان. يمكنك إعادة تحميل الصفحة للعودة فوراً.
          </p>
          <button
            type="button"
            className="btn btn-gold"
            style={{ padding: '10px 24px', borderRadius: 999, fontWeight: 600, cursor: 'pointer' }}
            onClick={() => {
              this.setState({ hasError: false })
              window.location.reload()
            }}
          >
            تحديث ومتابعة الطلب 🔄
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

export default function App() {
  return (
    <AppErrorBoundary>
      <StoreProvider>
        <BrowserRouter>
          <ScrollTop />
          <FloralBackground />
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="menu" element={<Menu />} />
              <Route path="reserve" element={<Reserve />} />
              <Route path="account" element={<Account />} />
              <Route path="order/:id" element={<OrderTracking />} />
              <Route path="track/:id" element={<OrderTracking />} />
            </Route>
            <Route path="admin/*" element={<Admin />} />
          </Routes>
        </BrowserRouter>
      </StoreProvider>
    </AppErrorBoundary>
  )
}
