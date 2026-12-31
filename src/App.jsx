import React, { useEffect, lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom'
import { StoreProvider } from './store.jsx'
import Layout from './Layout.jsx'
import { Home, Menu, Account, OrderTracking, ResetPasswordPage, PolicyPage, NotFound } from './Pages.jsx'

const Admin = lazy(() => import('./Admin.jsx'))

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    if (import.meta.env.DEV) {
      console.error('Kifaf application error caught:', error, errorInfo)
    }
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
          <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8, color: 'var(--cream, #eadbc8)' }}>
            حدث تحديث طارئ في الواجهة
          </h2>
          <p style={{ fontSize: 14, color: 'var(--muted, #b3a296)', maxWidth: 420, marginBottom: 16 }}>
            بيانات سلتك وطلبك محفوظة بأمان. يمكنك إعادة تحميل الصفحة للعودة فوراً.
          </p>
          {import.meta.env.DEV && this.state.error && (
            <div style={{
              margin: '0 auto 20px',
              padding: '10px 16px',
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              borderRadius: 8,
              color: '#fca5a5',
              fontSize: 12,
              direction: 'ltr',
              textAlign: 'left',
              maxWidth: 500,
              wordBreak: 'break-word',
            }}>
              <strong>Error:</strong> {this.state.error.message || String(this.state.error)}
            </div>
          )}
          <button
            type="button"
            className="btn btn-gold"
            style={{ padding: '10px 24px', borderRadius: 999, fontWeight: 600, cursor: 'pointer' }}
            onClick={() => {
              try { sessionStorage.setItem('kifaf.cart_open', '1') } catch {}
              this.setState({ hasError: false, error: null })
              window.location.reload()
            }}
          >
            تحديث ومتابعة الطلب
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

function ScrollTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null
    if (target) target.scrollIntoView({ block: 'start' })
    else window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

function VisibleViewport() {
  useEffect(() => {
    const viewport = window.visualViewport
    let frame
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--visible-height', `${viewport?.height || window.innerHeight}px`)
        document.documentElement.style.setProperty('--viewport-top', `${viewport?.offsetTop || 0}px`)
      })
    }
    update()
    window.addEventListener('resize', update)
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', update)
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
    }
  }, [])
  return null
}

export default function App() {
  return (
    <AppErrorBoundary>
      <StoreProvider>
        <BrowserRouter>
          <VisibleViewport />
          <ScrollTop />
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="menu" element={<Menu />} />
              <Route path="account" element={<Account />} />
              <Route path="reset-password" element={<ResetPasswordPage />} />
              <Route path="order/:id" element={<OrderTracking />} />
              <Route path="track/:id" element={<OrderTracking />} />
              <Route path="refund-policy" element={<PolicyPage policyKey="refund" />} />
              <Route path="shipping-policy" element={<PolicyPage policyKey="shipping" />} />
              <Route path="terms" element={<PolicyPage policyKey="terms" />} />
              <Route path="privacy-policy" element={<PolicyPage policyKey="privacy" />} />
              <Route path="*" element={<NotFound />} />
            </Route>
            <Route
              path="admin/*"
              element={(
                <Suspense
                  fallback={(
                    <div className="container kifaf-page-container" style={{ padding: '64px 0', textAlign: 'center' }}>
                      <div className="panel">جاري تحميل لوحة التحكم...</div>
                    </div>
                  )}
                >
                  <Admin />
                </Suspense>
              )}
            />
          </Routes>
        </BrowserRouter>
      </StoreProvider>
    </AppErrorBoundary>
  )
}
