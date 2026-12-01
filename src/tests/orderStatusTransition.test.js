import test from 'node:test'
import assert from 'node:assert/strict'
import { computeStatusTransition } from '../utils/orderStatusTransition.js'

const state = () => ({
  customers: [{ id: 'c1', points: 50 }],
  products: [{ id: 'p1', stock: 5, recipe: [{ ingredientId: 'milk', amount: 200 }] }],
  ingredients: [{ id: 'milk', stock: 1000 }],
})
const order = { id: 'o1', status: 'جديد', customerId: 'c1', pointsUsed: 0, pointsEarned: 24, items: [{ id: 'p1', qty: 2 }] }

test('cancelling restores stock and reverses earned points exactly once', () => {
  const t = computeStatusTransition(order, 'ملغي', state())
  assert.deepEqual(t.customerUpdate, { id: 'c1', points: 26 })
  assert.equal(t.orderPatch.actualPointsDeducted, 24)
  assert.deepEqual(t.productUpdates, [{ id: 'p1', stock: 7 }])
  assert.deepEqual(t.ingredientUpdates, [{ id: 'milk', stock: 1400 }])
})

test('cancel then restore returns points and stock to their original values', () => {
  const s = state()
  const cancel = computeStatusTransition(order, 'ملغي', s)
  const afterCancel = {
    customers: [{ id: 'c1', points: cancel.customerUpdate.points }],
    products: [{ ...s.products[0], stock: cancel.productUpdates[0].stock }],
    ingredients: [{ id: 'milk', stock: cancel.ingredientUpdates[0].stock }],
  }
  const restore = computeStatusTransition({ ...order, ...cancel.orderPatch }, 'قيد التحضير', afterCancel)
  assert.deepEqual(restore.customerUpdate, { id: 'c1', points: 50 })
  assert.deepEqual(restore.productUpdates, [{ id: 'p1', stock: 5 }])
  assert.deepEqual(restore.ingredientUpdates, [{ id: 'milk', stock: 1000 }])
})

test('cancelling never inflates points when the customer already spent them', () => {
  const s = state()
  s.customers[0].points = 10
  const t = computeStatusTransition(order, 'ملغي', s)
  assert.deepEqual(t.customerUpdate, { id: 'c1', points: 0 })
  assert.equal(t.orderPatch.actualPointsDeducted, 10)
})

test('normal status changes have no stock or points side effects', () => {
  const t = computeStatusTransition(order, 'قيد التحضير', state())
  assert.equal(t.customerUpdate, null)
  assert.deepEqual(t.productUpdates, [])
  assert.deepEqual(t.ingredientUpdates, [])
})
