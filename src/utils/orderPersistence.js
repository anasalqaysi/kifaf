import { formatOrderNotes } from './orderNotes.js'

// Supabase query builders are thenables, not native promises.
export async function requireQuery(query) {
  const result = await query
  if (!result || result.error) {
    throw result?.error || new Error('No response from database')
  }
  return result.data
}

const clampNonNeg = (v) => Math.max(0, Number(v) || 0)

/**
 * يحفظ الطلب في معاملة ذرية واحدة عبر جدول orders.
 * يتولى مشغّل قاعدة البيانات (private.process_new_order) التحقق من الأسعار
 * وخصم المخزون والمواد الخام وتحديث الكوبون ونقاط العميل على الخادم تلقائياً.
 */
export async function persistOrder(client, { order, customer }) {
  const notes = formatOrderNotes(order)
  const safeSubtotal = clampNonNeg(order.subtotal)
  const safeDiscount = Math.min(safeSubtotal, clampNonNeg(order.discount))
  const safePointsDiscount = Math.min(safeSubtotal - safeDiscount, clampNonNeg(order.pointsDiscount))
  const safePointsUsed = Math.floor(clampNonNeg(order.pointsUsed))
  const safeDeliveryFee = order.type === 'delivery' ? clampNonNeg(order.deliveryFee) : 0
  const safeTotal = clampNonNeg(order.total)
  const safePointsEarned = Math.floor(clampNonNeg(order.pointsEarned))

  // Let the database assign the number and atomically recalculate totals, stock, coupon uses, and points.
  const saved = await requireQuery(client.from('orders').insert({
    id: order.id,
    customer_id: customer?.id || null,
    customer_name: order.name,
    customer_phone: order.phone,
    order_type: order.type,
    table_number: order.table || null,
    items: order.items,
    subtotal: safeSubtotal,
    discount: safeDiscount,
    points_discount: safePointsDiscount,
    points_used: safePointsUsed,
    delivery_fee: safeDeliveryFee,
    delivery_lat: order.type === 'delivery' && order.deliveryLocation?.lat != null ? Number(order.deliveryLocation.lat) : null,
    delivery_lng: order.type === 'delivery' && order.deliveryLocation?.lng != null ? Number(order.deliveryLocation.lng) : null,
    total: safeTotal,
    coupon_code: order.coupon || null,
    payment_method: order.paymentMethod,
    status: 'جديد',
    points_earned: safePointsEarned,
    scheduled_for: order.scheduledFor || null,
    notes: notes || null,
  }).select(
    'id, order_number, created_at, subtotal, discount, points_discount, points_used, delivery_fee, delivery_lat, delivery_lng, delivery_zone_name, total, points_earned, points_credited, coupon_code, payment_method, payment_status, status, scheduled_for, notes'
  ).single())

  return { ...saved, hasSyncWarning: false }
}
