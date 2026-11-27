import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isPointInPolygon,
  calculateDistanceKm,
  findMatchingZone,
  evaluateDeliveryForLocation,
  DEFAULT_DELIVERY_ZONES,
} from '../utils/deliveryZones.js'

test('isPointInPolygon detects points inside and outside a box', () => {
  const box = [
    [10, 10],
    [10, 20],
    [20, 20],
    [20, 10],
  ]

  assert.equal(isPointInPolygon([15, 15], box), true) // inside
  assert.equal(isPointInPolygon([5, 5], box), false) // outside
  assert.equal(isPointInPolygon([25, 25], box), false) // outside
})

test('calculateDistanceKm calculates approximate distance correctly', () => {
  // Distance between two points in Riyadh (~5.5 km)
  const d = calculateDistanceKm(24.774, 46.638, 24.815, 46.660)
  assert.ok(d > 4 && d < 7, `Expected between 4 and 7 km, got ${d}`)
})

test('findMatchingZone picks the cheapest matching zone when points overlap', () => {
  const insideNearZone = { lat: 16.955, lng: 42.545 }
  const matched = findMatchingZone(insideNearZone, DEFAULT_DELIVERY_ZONES)
  assert.ok(matched)
  assert.equal(matched.price, 10)
})

test('evaluateDeliveryForLocation returns unsupported when outside zones and outside not allowed', () => {
  const farAway = { lat: 16.500, lng: 42.000 } // Far outside Jazan
  const res = evaluateDeliveryForLocation(farAway, DEFAULT_DELIVERY_ZONES, { allowOutsideDelivery: false })
  assert.equal(res.isCovered, false)
  assert.equal(res.fee, null)
  assert.ok(res.message.includes('خارج نطاقات التوصيل'))
})

test('evaluateDeliveryForLocation allows fallback fee if outside delivery is enabled', () => {
  const farAway = { lat: 16.500, lng: 42.000 }
  const res = evaluateDeliveryForLocation(farAway, DEFAULT_DELIVERY_ZONES, {
    allowOutsideDelivery: true,
    outsideDeliveryFee: 30,
  })
  assert.equal(res.isCovered, true)
  assert.equal(res.fee, 30)
})
