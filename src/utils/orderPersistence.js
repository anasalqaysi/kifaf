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

export async function persistOrder(client, { order, customer, ingredients, products, coupon }) {
  if (customer) {
    await requireQuery(client.from('customers').upsert({
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      password_hash: customer.pass,
      points: clampNonNeg(customer.points),
      role: customer.role === 'admin' ? 'admin' : 'customer',
      needs_password_change: Boolean(customer.needsPasswordChange),
    }).select('id').single())
  }

  const notes = formatOrderNotes(order)
  const safeSubtotal = clampNonNeg(order.subtotal)
  const safeDiscount = Math.min(safeSubtotal, clampNonNeg(order.discount))
  const safePointsDiscount = Math.min(safeSubtotal - safeDiscount, clampNonNeg(order.pointsDiscount))
  const safePointsUsed = Math.floor(clampNonNeg(order.pointsUsed))
  const safeDeliveryFee = clampNonNeg(order.deliveryFee)
  const safeTotal = clampNonNeg(order.total)
  const safePointsEarned = Math.floor(clampNonNeg(order.pointsEarned))

  // Let the database assign the number, including when two devices order together.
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
    total: safeTotal,
    coupon_code: order.coupon,
    payment_method: order.paymentMethod,
    status: order.status,
    points_earned: safePointsEarned,
    notes: notes || null,
  }).select('id, order_number, created_at').single())

  const updates = [
    ...ingredients.map((ing) => requireQuery(client.from('ingredients')
      .update({ stock: clampNonNeg(ing.stock) }).eq('id', ing.id).select('id').single())),
    ...products.map((product) => requireQuery(client.from('products')
      .update({ stock: clampNonNeg(product.stock) }).eq('id', product.id).select('id').single())),
  ]
  if (customer) {
    updates.push(requireQuery(client.from('customers').update({
      points: Math.max(0, clampNonNeg(customer.points) - safePointsUsed + safePointsEarned),
    }).eq('id', customer.id).select('id').single()))
  }
  if (coupon) {
    updates.push(requireQuery(client.from('coupons').update({ uses: clampNonNeg(coupon.uses) + 1 })
      .eq('id', coupon.id).select('id').single()))
  }

  // The order is already saved: an inventory failure must not invite a duplicate order.
  const results = await Promise.allSettled(updates)
  const failures = results.filter((result) => result.status === 'rejected')
  failures.forEach((result) => console.error('Order follow-up sync failed:', result.reason))
  return { ...saved, hasSyncWarning: failures.length > 0 }
}
