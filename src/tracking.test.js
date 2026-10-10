import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'

test('tracking renders existing and missing orders without notification globals', { timeout: 15000 }, async (t) => {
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
        if (id === '\0tracking-test') return ['store.jsx', 'Pages.jsx'].map((file, i) =>
          `export { ${i ? 'OrderTracking' : 'StoreProvider'} } from ${JSON.stringify(fileURLToPath(new URL(file, import.meta.url)))};`).join('\n')
      },
    }],
  })
  const { output } = await bundle.generate({ format: 'esm' })
  await bundle.close()
  const { StoreProvider, OrderTracking } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)
  const storage = new Map()
  const local = { getItem: (key) => storage.get(key) || null }
  for (const [key, value] of Object.entries({ localStorage: local, sessionStorage: { getItem: () => null } })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key])
  }
  storage.set('kifaf.db.v5', JSON.stringify({ orders: [{
    id: 'tracking-order', no: 1007, name: 'عميل الاختبار', phone: '0551111111',
    type: 'pickup', status: 'قيد التحضير', items: [], createdAt: 1791630000000,
    subtotal: 24, total: 24, pointsEarned: 24,
  }, {
    id: 'other-order', no: 1008, name: 'عميل الاختبار', phone: '0551111111',
    type: 'pickup', status: 'قيد التحضير', items: [], createdAt: 1791630000001,
    subtotal: 24, total: 24,
  }] }))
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
  assert.match(render('/order/missing'), /الطلب غير موجود/)
})
