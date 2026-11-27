import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateOrderTotal } from '../utils/pricing.js'

test('pickup has no delivery fee', () => {
  assert.deepEqual(calculateOrderTotal({ subtotal: 22, type: 'pickup' }), { pointsUsed: 0, pointsDiscount: 0, deliveryFee: 0, total: 22 })
})

test('delivery adds 10 once per order, independently of quantity', () => {
  for (const subtotal of [22, 44, 66]) {
    const result = calculateOrderTotal({ subtotal, type: 'delivery' })
    assert.equal(result.deliveryFee, 10)
    assert.equal(result.total, subtotal + 10)
  }
})

test('switching back to pickup removes the delivery fee', () => {
  const order = { subtotal: 22, couponDiscount: 2.2 }
  assert.equal(calculateOrderTotal({ ...order, type: 'delivery' }).total, 29.8)
  assert.equal(calculateOrderTotal({ ...order, type: 'pickup' }).total, 19.8)
})

test('loyalty points discount products while delivery remains 10', () => {
  assert.deepEqual(calculateOrderTotal({ subtotal: 22, type: 'delivery', points: 200, usePoints: true }), { pointsUsed: 200, pointsDiscount: 20, deliveryFee: 10, total: 12 })
})

test('a fully discounted product subtotal still includes the delivery fee', () => {
  assert.deepEqual(calculateOrderTotal({ subtotal: 22, couponDiscount: 22, type: 'delivery', points: 100, usePoints: true }), { pointsUsed: 0, pointsDiscount: 0, deliveryFee: 10, total: 10 })
})

test('insufficient points and unchecked redemption do not discount the order', () => {
  assert.equal(calculateOrderTotal({ subtotal: 22, type: 'delivery', points: 20, usePoints: true }).total, 32)
  assert.equal(calculateOrderTotal({ subtotal: 22, type: 'delivery', points: 100, usePoints: false }).total, 32)
})

test('negative customFee or couponDiscount are clamped to non-negative values', () => {
  assert.equal(calculateOrderTotal({ subtotal: 22, type: 'delivery', deliveryFee: -50, couponDiscount: -10 }).total, 22)
})
