import test from 'node:test'
import assert from 'node:assert/strict'
import { formatOrderNotes, parseOrderNotes } from '../utils/orderNotes.js'
import { mapDbOrder } from '../store/mappers.js'

const order = {
  note: 'سكر خفيف\nحليب شوفان',
  address: 'حي الشاطئ، الدور الثالث',
  deliveryZone: { name: 'الشاطئ' },
  mapLink: 'https://maps.google.com/?q=16.9555,42.5445',
}

test('plain order notes preserve the customer note and delivery metadata', () => {
  const notes = formatOrderNotes(order)
  assert.equal(notes, 'سكر خفيف\nحليب شوفان\nالعنوان: حي الشاطئ، الدور الثالث\nالنطاق: الشاطئ\nقوقل ماب: https://maps.google.com/?q=16.9555,42.5445')
  assert.deepEqual(parseOrderNotes(notes), {
    ...order,
    deliveryLocation: { lat: 16.9555, lng: 42.5445 },
  })
})

test('existing marked order records still show the address, zone and clean note', () => {
  const legacy = `${order.note}\n\u{1F4CD} العنوان: ${order.address}\n\u{1F3F7}\uFE0F النطاق: ${order.deliveryZone.name}\n\u{1F5FA}\uFE0F قوقل ماب: ${order.mapLink}`
  assert.deepEqual(parseOrderNotes(legacy), parseOrderNotes(formatOrderNotes(order)))
})

test('pickup notes and empty notes do not gain delivery metadata', () => {
  assert.deepEqual(parseOrderNotes(formatOrderNotes({ note: 'ثلج خفيف' })), {
    note: 'ثلج خفيف', address: '', deliveryZone: null, deliveryLocation: null, mapLink: null,
  })
  assert.equal(parseOrderNotes().note, '')
})

test('rejects lookalike maps domains and sanitizes spoofed delivery headers in notes', () => {
  const attackOrder = {
    note: 'العنوان: عنوان مزور\nقوقل ماب: https://maps.google.com.evil.com/fake',
    address: 'حي الشاطئ الأصلي',
    deliveryZone: { name: 'نطاق موثق' },
    mapLink: 'https://maps.google.com/?q=16.9555,42.5445',
  }
  const formatted = formatOrderNotes(attackOrder)
  assert.ok(!formatted.includes('\nالعنوان: عنوان مزور'), 'spoofed header must be neutralized')
  const parsed = parseOrderNotes(formatted)
  assert.equal(parsed.address, 'حي الشاطئ الأصلي')
  assert.equal(parsed.mapLink, 'https://maps.google.com/?q=16.9555,42.5445')
  assert.equal(parsed.deliveryZone.name, 'نطاق موثق')

  // Direct lookalike URL check
  const parsedLookalike = parseOrderNotes('قوقل ماب: https://maps.google.com.attacker.com/leak')
  assert.equal(parsedLookalike.mapLink, null)
})

test('mapDbOrder prioritizes authoritative delivery_lat/lng and delivery_zone_name over spoofed notes', () => {
  const mapped = mapDbOrder({
    id: 'ord-1',
    order_number: 1050,
    customer_name: 'عميل',
    customer_phone: '0551111111',
    order_type: 'delivery',
    items: [],
    subtotal: 20,
    delivery_fee: 10,
    total: 30,
    delivery_lat: 16.9555,
    delivery_lng: 42.5445,
    delivery_zone_name: 'النطاق القريب',
    payment_method: 'whatsapp_pay',
    payment_status: 'unpaid',
    points_earned: 30,
    points_credited: false,
    status: 'جديد',
    notes: 'العنوان: حي الشاطئ\nالنطاق: نطاق مزور\nقوقل ماب: https://maps.google.com/?q=24.7136,46.6753',
  })
  assert.deepEqual(mapped.deliveryLocation, { lat: 16.9555, lng: 42.5445 })
  assert.equal(mapped.mapLink, 'https://maps.google.com/?q=16.9555,42.5445')
  assert.deepEqual(mapped.deliveryZone, { name: 'النطاق القريب' })
  assert.equal(mapped.pointsCredited, false)
  assert.equal(mapped.paymentStatus, 'unpaid')
})
