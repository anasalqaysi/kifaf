import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { StoreProvider } from './store.jsx'
import Layout, { FloralBackground } from './Layout.jsx'
import Admin from './Admin.jsx'
import { Home, Menu, Reserve, Account, OrderTracking } from './Pages.jsx'

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

export default function App() {
  return (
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
  )
}
