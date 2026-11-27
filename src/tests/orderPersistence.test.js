import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { persistOrder, requireQuery } from '../utils/orderPersistence.js'

const fixture = () => ({
  order: {
    id: 'test-order', no: 1001, name: 'عميل الاختبار', phone: '0551111111',
    type: 'delivery', items: [{ id: 'p1', qty: 2, price: 24 }], subtotal: 48,
    discount: 5, pointsDiscount: 10, pointsUsed: 100, deliveryFee: 15, total: 48,
    coupon: 'TEST5', paymentMethod: 'cash', status: 'جديد', pointsEarned: 48,
    note: 'سكر خفيف', address: 'عنوان الاختبار', deliveryZone: { name: 'نطاق الاختبار' },
    mapLink: 'https://maps.google.com/?q=16.95,42.54',
  },
  customer: { id: 'c1', name: 'عميل الاختبار', phone: '0551111111', pass: 'test-pass', points: 120, role: 'customer' },
  ingredients: [{ id: 'milk', stock: 560 }],
  products: [{ id: 'p1', stock: 18 }],
  coupon: { id: 'coupon1', uses: 3 },
})

function database(handler = () => null) {
  const calls = []
  const client = createClient('https://test.invalid', 'test-public-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input)
        const call = { table: url.pathname.split('/').pop(), method: init.method, body: JSON.parse(init.body || 'null'), url }
        calls.push(call)
        const failure = handler(call)
        if (failure) return new Response(JSON.stringify(failure), { status: 400, headers: { 'Content-Type': 'application/json' } })
        const row = call.table === 'orders'
          ? { id: 'test-order', order_number: 2042, created_at: '2026-10-10T10:00:00Z' }
          : { id: call.body?.id || url.searchParams.get('id')?.slice(3) }
        return new Response(JSON.stringify(row), { status: 200, headers: { 'Content-Type': 'application/json' } })
      },
    },
  })
  return { client, calls }
}

test('confirmed order uses its database number and synchronizes stock, points and coupon', async () => {
  const { client, calls } = database()
  const result = await persistOrder(client, fixture())
  assert.equal(result.order_number, 2042)
  assert.equal(result.hasSyncWarning, false)
  const insert = calls.find((call) => call.table === 'orders')
  assert.equal(insert.body.id, 'test-order')
  assert.equal(insert.body.customer_id, 'c1')
  assert.equal('order_number' in insert.body, false)
  assert.match(insert.body.notes, /سكر خفيف\nالعنوان: عنوان الاختبار/)
  assert.match(insert.body.notes, /https:\/\/maps.google.com/)
  assert.equal(calls[0].body.points, 120, 'points must not change before order confirmation')
  assert.equal(calls.find((call) => call.table === 'customers' && call.method === 'PATCH').body.points, 68)
  assert.equal(calls.find((call) => call.table === 'products').body.stock, 18)
  assert.equal(calls.find((call) => call.table === 'ingredients').body.stock, 560)
  assert.equal(calls.find((call) => call.table === 'coupons').body.uses, 4)
})

test('failed order save does not deduct inventory, points or coupon usage', async () => {
  const { client, calls } = database((call) => call.table === 'orders' ? { code: 'TEST_FAILURE', message: 'Order denied' } : null)
  await assert.rejects(persistOrder(client, fixture()), (error) => error.code === 'TEST_FAILURE')
  assert.deepEqual(calls.map((call) => [call.table, call.method]), [['customers', 'POST'], ['orders', 'POST']])
  assert.equal(calls[0].body.points, 120)
})

test('customer save failure prevents creating an unlinked order', async () => {
  const { client, calls } = database(() => ({ code: 'CUSTOMER_FAILURE', message: 'Customer denied' }))
  await assert.rejects(persistOrder(client, fixture()), (error) => error.code === 'CUSTOMER_FAILURE')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].table, 'customers')
})

test('inventory failure after order confirmation returns a warning without retrying the order', async (t) => {
  t.mock.method(console, 'error', () => {})
  const { client, calls } = database((call) => call.table === 'ingredients' ? { code: 'STOCK_FAILURE', message: 'Stock denied' } : null)
  const result = await persistOrder(client, fixture())
  assert.equal(result.order_number, 2042)
  assert.equal(result.hasSyncWarning, true)
  assert.equal(calls.filter((call) => call.table === 'orders').length, 1)
  assert.ok(calls.some((call) => call.table === 'products'), 'other updates still finish')
})

test('query handling supports Supabase thenables and rejects reported errors', async () => {
  assert.equal(await requireQuery({ then: (resolve) => resolve({ data: 42, error: null }) }), 42)
  await assert.rejects(requireQuery({ then: (resolve) => resolve({ data: null, error: new Error('Denied') }) }), /Denied/)
  await assert.rejects(requireQuery(Promise.reject(new Error('Network failure'))), /Network failure/)
})
