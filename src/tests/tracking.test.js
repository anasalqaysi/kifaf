import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'

test('customer orders separate active tracking from archived orders', { timeout: 15000 }, async (t) => {
  // Bundle the real components with cloud access disabled, without loading .env.
  const bundle = await rolldown({
    input: 'tracking-test',
    transform: { jsx: 'react-jsx' },
    plugins: [{
      name: 'tracking-test',
      resolveId(source) {
        if (source === 'tracking-test') return '\0tracking-test'
        if (source === 'react' || source.startsWith('react/') || source === 'react-router-dom') {
          return { id: import.meta.resolve(source), external: true }
        }
        if (source.endsWith('/supabase') || source.endsWith('/supabase.js')) return '\0offline-database'
      },
      load(id) {
        if (id === '\0offline-database') return 'export const supabase = null; export const isSupabaseConfigured = false;'
        if (id === '\0tracking-test') return ['../store.jsx', '../Pages.jsx'].map((file, i) =>
          `export { ${i ? 'OrderTracking, Account' : 'StoreProvider'} } from ${JSON.stringify(fileURLToPath(new URL(file, import.meta.url)))};`).join('\n')
      },
    }],
  })
  const { output } = await bundle.generate({ format: 'esm' })
  await bundle.close()
  const { StoreProvider, OrderTracking, Account } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)
  const storage = new Map()
  const local = { getItem: (key) => storage.get(key) || null }
  let sessionId = null
  for (const [key, value] of Object.entries({ localStorage: local, sessionStorage: { getItem: () => sessionId } })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key])
  }
  const testCustomers = [
    { id: 'c1', name: 'عميل الاختبار', phone: '0551111111', pass: '', points: 20, role: 'customer', createdAt: 1791630000000 },
  ]
  storage.set('kifaf.db.v5', JSON.stringify({
    customers: testCustomers,
    orders: [{
      id: 'tracking-order', no: 1007, name: 'عميل الاختبار', phone: '0551111111',
      type: 'pickup', status: 'قيد التحضير', items: [], createdAt: 1791630000000,
      subtotal: 24, total: 24, pointsEarned: 24,
    }, {
      id: 'other-order', no: 1008, name: 'عميل الاختبار', phone: '0551111111',
      type: 'pickup', status: 'قيد التحضير', items: [], createdAt: 1791630000001,
      subtotal: 24, total: 24,
    }]
  }))
  const render = (path) => renderToStaticMarkup(React.createElement(StoreProvider, null,
    React.createElement(MemoryRouter, { initialEntries: [path] },
      React.createElement(Routes, null, React.createElement(Route, {
        path: '/order/:id', element: React.createElement(OrderTracking),
      })))))
  const existing = render('/order/tracking-order')
  assert.match(existing, /1007/)
  assert.match(existing, /جاري التحضير/)
  assert.match(existing, /موقع استلام طلبك من الفرع/)
  assert.doesNotMatch(existing, /إشعارات الطلب مفعلة/)
  assert.doesNotMatch(existing, /1008/, 'one tracking link must not reveal the customer’s other orders')
  assert.doesNotMatch(existing, /0551111111/, 'unauthenticated tracking link must mask customer phone')
  assert.match(render('/order/missing'), /الطلب غير موجود/)
  assert.match(render('/order/1007'), /الطلب غير موجود/, 'unauthenticated visitor cannot enumerate by sequential order number')

  sessionId = 'c1'
  const orders = JSON.parse(storage.get('kifaf.db.v5')).orders
  orders.push(...[
    { id: 'completed', no: 1009, status: 'مكتمل' },
    { id: 'cancelled', no: 1010, status: 'ملغي' },
    { id: 'foreign', no: 9999, status: 'جديد', phone: '0553333333' },
  ].map((order) => ({ ...orders[0], ...order })))
  storage.set('kifaf.db.v5', JSON.stringify({ customers: testCustomers, orders }))
  const renderAccount = () => renderToStaticMarkup(React.createElement(StoreProvider, null,
    React.createElement(MemoryRouter, { initialEntries: ['/account#orders'] }, React.createElement(Account))))
  const account = renderAccount()
  const [active, archive] = account.slice(account.indexOf('id="orders"')).split('id="order-archive"')
  assert.match(active, /1007/)
  assert.match(active, /1008/)
  assert.doesNotMatch(active, /1009|1010|9999/)
  assert.match(archive, /1009/)
  assert.match(archive, /1010/)
  assert.match(archive, /<details>/)
  assert.doesNotMatch(archive, /customer-order-card|تتبع مباشر|تتبع الطلب|1007|1008|9999/)
  const switcher = render('/order/tracking-order').split('order-track-header')[0]
  assert.match(switcher, /1008/)
  assert.doesNotMatch(switcher, /1009|1010|9999/)

  storage.set('kifaf.db.v5', JSON.stringify({
    customers: testCustomers,
    orders: orders.map((order) =>
      order.status === 'قيد التحضير' ? { ...order, status: 'مكتمل' } : order)
  }))
  const finished = renderAccount()
  assert.match(finished, /لا توجد طلبات قائمة حالياً/)
  assert.doesNotMatch(finished, /customer-order-card/)
  assert.match(finished.slice(finished.indexOf('id="order-archive"')), /1007/)
  assert.match(finished.slice(finished.indexOf('id="order-archive"')), /1008/)
})
