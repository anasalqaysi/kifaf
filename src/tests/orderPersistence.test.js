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
  customer: { id: 'c1', name: 'عميل الاختبار', phone: '0551111111', points: 120, role: 'customer' },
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
        const row = {
          id: 'test-order',
          order_number: 2042,
          created_at: '2026-10-10T10:00:00Z',
          subtotal: 48,
          discount: 5,
          points_discount: 10,
          points_used: 100,
          delivery_fee: 15,
          total: 48,
          points_earned: 48,
          coupon_code: 'TEST5',
          status: 'جديد',
        }
        return new Response(JSON.stringify(row), { status: 200, headers: { 'Content-Type': 'application/json' } })
      },
    },
  })
  return { client, calls }
}

test('confirmed order uses a single atomic insert and returns server-computed fields', async () => {
  const { client, calls } = database()
  const result = await persistOrder(client, fixture())
  assert.equal(result.order_number, 2042)
  assert.equal(result.total, 48)
  assert.equal(result.points_earned, 48)
  assert.equal(result.hasSyncWarning, false)
  // Must NOT issue direct client writes to customers, products, ingredients, or coupons
  assert.deepEqual(calls.map((call) => [call.table, call.method]), [['orders', 'POST']])
  const insert = calls[0]
  assert.equal(insert.body.id, 'test-order')
  assert.equal(insert.body.customer_id, 'c1')
  assert.equal(insert.body.status, 'جديد')
  assert.equal('order_number' in insert.body, false)
  assert.match(insert.body.notes, /سكر خفيف\nالعنوان: عنوان الاختبار/)
  assert.match(insert.body.notes, /https:\/\/maps.google.com/)
})

test('pickup order always submits zero delivery fee regardless of client value', async () => {
  const { client, calls } = database()
  const data = fixture()
  data.order.type = 'pickup'
  data.order.deliveryFee = 25
  await persistOrder(client, data)
  assert.equal(calls[0].body.delivery_fee, 0)
})

test('failed order insert rejects cleanly without side-effect writes', async () => {
  const { client, calls } = database(() => ({ code: 'P0001', message: 'INSUFFICIENT_PRODUCT_STOCK: ماتشا' }))
  await assert.rejects(persistOrder(client, fixture()), (error) => error.code === 'P0001')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].table, 'orders')
})

test('query handling supports Supabase thenables and rejects reported errors', async () => {
  assert.equal(await requireQuery({ then: (resolve) => resolve({ data: 42, error: null }) }), 42)
  await assert.rejects(requireQuery({ then: (resolve) => resolve({ data: null, error: new Error('Denied') }) }), /Denied/)
  await assert.rejects(requireQuery(Promise.reject(new Error('Network failure'))), /Network failure/)
})
