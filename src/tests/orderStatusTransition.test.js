import test from 'node:test'
import assert from 'node:assert/strict'
import { computeStatusTransition } from '../utils/orderStatusTransition.js'

const state = () => ({
  customers: [{ id: 'c1', points: 50 }],
  products: [
    {
      id: 'p1',
      stock: 5,
      recipe: [
        { type: 'ingredient', id: 'milk', amount: 200, unit: 'مل' },
        { type: 'prep', id: 'cream', amount: 50, unit: 'جرام' },
      ],
    },
    { id: 'p2', stock: 12, recipe: [] },
  ],
  ingredients: [{ id: 'milk', unit: 'مل', stock: 1000 }],
  preparations: [{ id: 'cream', yieldUnit: 'جرام', stock: 500 }],
})

const order = {
  id: 'o1',
  status: 'جديد',
  customerId: 'c1',
  pointsUsed: 0,
  pointsEarned: 24,
  items: [
    { id: 'p1', qty: 2 },
    { id: 'p2', qty: 3 },
  ],
}

test('cancelling restores ingredients and preps for recipe products, product stock for non-recipe products, and reverses earned points', () => {
  const t = computeStatusTransition(order, 'ملغي', state())
  assert.deepEqual(t.customerUpdate, { id: 'c1', points: 26 })
  assert.equal(t.orderPatch.actualPointsDeducted, 24)
  assert.deepEqual(t.productUpdates, [{ id: 'p2', stock: 15 }])
  assert.deepEqual(t.ingredientUpdates, [{ id: 'milk', stock: 1400 }])
  assert.deepEqual(t.preparationUpdates, [{ id: 'cream', stock: 600 }])
})

test('cancel then restore returns points, ingredients, preparations, and non-recipe product stock to original values', () => {
  const s = state()
  const cancel = computeStatusTransition(order, 'ملغي', s)
  const afterCancel = {
    customers: [{ id: 'c1', points: cancel.customerUpdate.points }],
    products: s.products.map((p) => {
      const u = cancel.productUpdates.find((x) => x.id === p.id)
      return u ? { ...p, stock: u.stock } : p
    }),
    ingredients: [{ id: 'milk', unit: 'مل', stock: cancel.ingredientUpdates[0].stock }],
    preparations: [{ id: 'cream', yieldUnit: 'جرام', stock: cancel.preparationUpdates[0].stock }],
  }
  const restore = computeStatusTransition({ ...order, ...cancel.orderPatch }, 'قيد التحضير', afterCancel)
  assert.deepEqual(restore.customerUpdate, { id: 'c1', points: 50 })
  assert.deepEqual(restore.productUpdates, [{ id: 'p2', stock: 12 }])
  assert.deepEqual(restore.ingredientUpdates, [{ id: 'milk', stock: 1000 }])
  assert.deepEqual(restore.preparationUpdates, [{ id: 'cream', stock: 500 }])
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
  assert.deepEqual(t.preparationUpdates, [])
})

test('cancelling an order whose points were not yet credited only refunds pointsUsed', () => {
  const uncredited = { ...order, pointsUsed: 100, pointsEarned: 35, pointsCredited: false }
  const t = computeStatusTransition(uncredited, 'ملغي', state())
  assert.deepEqual(t.customerUpdate, { id: 'c1', points: 150 })
  assert.equal(t.orderPatch.pointsCredited, false)
  assert.equal(t.orderPatch.actualPointsDeducted, 0)
})

test('completing an order credits earned points exactly once when pointsCredited is false', () => {
  const uncredited = { ...order, pointsEarned: 35, pointsCredited: false }
  const t = computeStatusTransition(uncredited, 'مكتمل', state())
  assert.deepEqual(t.customerUpdate, { id: 'c1', points: 85 })
  assert.equal(t.orderPatch.pointsCredited, true)

  const alreadyCredited = { ...order, status: 'جاهز للاستلام', pointsEarned: 35, pointsCredited: true }
  const t2 = computeStatusTransition(alreadyCredited, 'مكتمل', state())
  assert.equal(t2.customerUpdate, null)
})

test('restoring a cancelled uncredited order only credits earned points when restored to completed', () => {
  const cancelledUncredited = { ...order, status: 'ملغي', pointsUsed: 0, pointsEarned: 30, pointsCredited: false }
  const toNew = computeStatusTransition(cancelledUncredited, 'جديد', state())
  assert.equal(toNew.customerUpdate.points, 50)
  assert.equal(toNew.orderPatch.pointsCredited, undefined)

  const toDone = computeStatusTransition(cancelledUncredited, 'مكتمل', state())
  assert.equal(toDone.customerUpdate.points, 80)
  assert.equal(toDone.orderPatch.pointsCredited, true)
})
