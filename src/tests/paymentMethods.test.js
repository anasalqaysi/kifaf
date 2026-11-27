import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isManualCoordinationPayment,
  getPaymentMethodLabel,
  normalizeWhatsappNumber,
  buildAdminPaymentWhatsAppUrl,
  buildCustomerPaymentWhatsAppUrl,
  validateCardInput,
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
  assert.equal(getPaymentMethodLabel('cash', 'pickup'), 'الدفع في الفرع')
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

test('builds admin WhatsApp bank transfer and payment link URLs with order details', () => {
  const bankUrl = buildAdminPaymentWhatsAppUrl({
    order: sampleOrder,
    paymentSettings: {
      bankName: 'مصرف الراجحي',
      accountHolder: 'مقهى كفاف',
      iban: 'SA1234567890123456789012',
    },
    mode: 'bank',
    origin: 'https://kifaf.vercel.app',
  })
  assert.ok(bankUrl.startsWith('https://wa.me/966551234567?text='))
  const decodedBank = decodeURIComponent(bankUrl.split('text=')[1])
  assert.ok(decodedBank.includes('#1042'))
  assert.ok(decodedBank.includes('مصرف الراجحي'))
  assert.ok(decodedBank.includes('SA1234567890123456789012'))
  assert.ok(decodedBank.includes('https://kifaf.vercel.app/order/ord_123'))

  const linkUrl = buildAdminPaymentWhatsAppUrl({
    order: sampleOrder,
    mode: 'link',
    customPaymentLink: 'https://pay.example.com/inv/1042',
    origin: 'https://kifaf.vercel.app',
  })
  const decodedLink = decodeURIComponent(linkUrl.split('text=')[1])
  assert.ok(decodedLink.includes('https://pay.example.com/inv/1042'))
})

test('builds customer WhatsApp payment request URL reflecting chosen preference', () => {
  const customerUrl = buildCustomerPaymentWhatsAppUrl({
    order: sampleOrder,
    cafeWhatsapp: '0502039414',
  })
  assert.ok(customerUrl.startsWith('https://wa.me/966502039414?text='))
  const decoded = decodeURIComponent(customerUrl.split('text=')[1])
  assert.ok(decoded.includes('#1042'))
  assert.ok(decoded.includes('الحساب البنكي'))
})

test('validateCardInput and authorizeGatewayPayment enforce Luhn, expiry, CVV, and gateway adapter verification', async () => {
  assert.equal(validateCardInput({ number: '', name: '', expiry: '', cvv: '' }).valid, false)
  assert.equal(validateCardInput({ number: '4532 0151 1283 0367', name: 'Anas', expiry: '12/29', cvv: '123' }).valid, false)

  const validCard = { number: '4532 0151 1283 0366', name: 'Anas', expiry: '12/29', cvv: '123' }
  const cardRes = validateCardInput(validCard)
  assert.equal(cardRes.valid, true)
  assert.equal(cardRes.maskedLast4, '0366')

  // Cash on delivery succeeds without gateway adapter
  const cashAuth = await authorizeGatewayPayment({ method: 'cash', total: 46, phone: '0551234567' })
  assert.equal(cashAuth.authorized, true)

  // Card/Apple Pay without connected gateway adapter rejects cleanly
  await assert.rejects(
    authorizeGatewayPayment({ method: 'card', total: 46, phone: '0551234567', cardDetails: validCard, adapter: null }),
    /قيد الربط/
  )

  // With connected gateway adapter, returns verified transactionId and only passes masked metadata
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
    cardDetails: validCard,
    adapter: mockAdapter,
  })
  assert.equal(paidAuth.authorized, true)
  assert.equal(paidAuth.transactionId, 'tx_live_987')
  assert.equal(receivedPayload.cardMeta.maskedLast4, '0366')
  assert.equal('cvv' in receivedPayload.cardMeta, false)
})

