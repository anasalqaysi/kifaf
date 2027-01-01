import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isManualCoordinationPayment,
  getPaymentMethodLabel,
  normalizeWhatsappNumber,
  sanitizeStoreWhatsapp,
  buildAdminPaymentWhatsAppUrl,
  buildCustomerPaymentWhatsAppUrl,
  authorizeGatewayPayment,
} from '../utils/paymentMethods.js'

const sampleOrder = {
  id: 'ord_123',
  no: 1042,
  name: 'سارة أحمد',
  phone: '0551234567',
  type: 'delivery',
  total: 46,
  paymentMethod: 'whatsapp_bank',
  items: [
    { name: 'آيس ماتشا لاتيه', qty: 1 },
    { name: 'قهوة مختصة V60 بارد', qty: 1 },
  ],
}

test('identifies manual WhatsApp coordination payment methods accurately', () => {
  assert.equal(isManualCoordinationPayment('whatsapp_pay'), true)
  assert.equal(isManualCoordinationPayment('whatsapp_bank'), true)
  assert.equal(isManualCoordinationPayment('whatsapp_link'), true)
  assert.equal(isManualCoordinationPayment('cash'), false)
  assert.equal(isManualCoordinationPayment('apple_pay'), false)
  assert.equal(isManualCoordinationPayment('card'), false)
})

test('formats Arabic payment labels based on method and fulfillment type', () => {
  assert.equal(getPaymentMethodLabel('cash', 'pickup'), 'الدفع عند الاستلام')
  assert.equal(getPaymentMethodLabel('cash', 'delivery'), 'الدفع عند الاستلام')
  assert.equal(getPaymentMethodLabel('whatsapp_bank', 'pickup'), 'تحويل بنكي (عبر واتساب)')
  assert.equal(getPaymentMethodLabel('whatsapp_link', 'delivery'), 'رابط دفع مباشر (عبر واتساب)')
  assert.equal(getPaymentMethodLabel('apple_pay', 'pickup'), 'Apple Pay')
})

test('normalizes Saudi phone numbers into international WhatsApp digits', () => {
  assert.equal(normalizeWhatsappNumber('0551234567'), '966551234567')
  assert.equal(normalizeWhatsappNumber('+966 55 123 4567'), '966551234567')
  assert.equal(normalizeWhatsappNumber('551234567'), '966551234567')
})

test('sanitizeStoreWhatsapp filters placeholder dummy numbers and normalizes valid ones', () => {
  assert.equal(sanitizeStoreWhatsapp('0500000000'), '')
  assert.equal(sanitizeStoreWhatsapp('966500000000'), '')
  assert.equal(sanitizeStoreWhatsapp('+966 50 000 0000'), '')
  assert.equal(sanitizeStoreWhatsapp('500000000'), '')
  assert.equal(sanitizeStoreWhatsapp('0551234567'), '966551234567')
  assert.equal(sanitizeStoreWhatsapp('+966 55 123 4567'), '966551234567')
})

test('builds admin WhatsApp bank transfer and payment link URLs with order details', () => {
  const bankUrl = buildAdminPaymentWhatsAppUrl({
    order: sampleOrder,
    paymentSettings: {
      bankName: 'مصرف الراجحي',
      accountHolder: 'مقهى كفاف',
      iban: 'SA1234567890123456789012',
    },
    mode: 'bank',
    origin: 'https://kifaf.app',
  })
  assert.ok(bankUrl.startsWith('https://wa.me/966551234567?text='))
  const decodedBank = decodeURIComponent(bankUrl.split('text=')[1])
  assert.ok(decodedBank.includes('#1042'))
  assert.ok(decodedBank.includes('مصرف الراجحي'))
  assert.ok(decodedBank.includes('SA1234567890123456789012'))
  assert.ok(decodedBank.includes('https://kifaf.app/order/ord_123'))

  const linkUrl = buildAdminPaymentWhatsAppUrl({
    order: sampleOrder,
    mode: 'link',
    customPaymentLink: 'https://pay.example.com/inv/1042',
    origin: 'https://kifaf.app',
  })
  const decodedLink = decodeURIComponent(linkUrl.split('text=')[1])
  assert.ok(decodedLink.includes('https://pay.example.com/inv/1042'))
})

test('builds customer WhatsApp payment request URL reflecting chosen preference', () => {
  const customerUrl = buildCustomerPaymentWhatsAppUrl({
    order: sampleOrder,
    cafeWhatsapp: '0551234567',
  })
  assert.ok(customerUrl.startsWith('https://wa.me/966551234567?text='))
  const decoded = decodeURIComponent(customerUrl.split('text=')[1])
  assert.ok(decoded.includes('#1042'))
  assert.ok(decoded.includes('الحساب البنكي'))
})

test('authorizeGatewayPayment avoids raw card data and enforces hosted gateway adapter verification', async () => {
  // Cash on delivery succeeds without gateway adapter
  const cashAuth = await authorizeGatewayPayment({ method: 'cash', total: 46, phone: '0551234567' })
  assert.equal(cashAuth.authorized, true)
  assert.equal(cashAuth.status, 'cash_on_delivery')

  // Manual WhatsApp coordination succeeds without gateway adapter
  const manualAuth = await authorizeGatewayPayment({ method: 'whatsapp_pay', total: 46, phone: '0551234567' })
  assert.equal(manualAuth.authorized, true)
  assert.equal(manualAuth.status, 'pending_manual_payment')

  // Card/Apple Pay without connected hosted gateway adapter rejects cleanly
  await assert.rejects(
    authorizeGatewayPayment({ method: 'card', total: 46, phone: '0551234567', adapter: null }),
    /قيد الربط/
  )

  // With connected hosted gateway adapter, returns verified transactionId and never passes raw card/CVV fields
  let receivedPayload = null
  const mockAdapter = {
    authorize: async (payload) => {
      receivedPayload = payload
      return { authorized: true, transactionId: 'tx_live_987' }
    },
  }
  const paidAuth = await authorizeGatewayPayment({
    method: 'card',
    total: 46,
    phone: '0551234567',
    customerName: 'سارة',
    adapter: mockAdapter,
  })
  assert.equal(paidAuth.authorized, true)
  assert.equal(paidAuth.status, 'paid')
  assert.equal(paidAuth.transactionId, 'tx_live_987')
  assert.deepEqual(Object.keys(receivedPayload).sort(), ['amount', 'currency', 'customerName', 'method', 'phone'])
  assert.equal(receivedPayload.currency, 'SAR')
  assert.equal('cardMeta' in receivedPayload, false)
  assert.equal('cardDetails' in receivedPayload, false)
  assert.equal('cvv' in receivedPayload, false)
})

