import test from 'node:test'
import assert from 'node:assert/strict'
import { formatOrderNotes, parseOrderNotes } from './orderNotes.js'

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
