// Supabase query builders are thenables, not native promises.
export async function requireQuery(query) {
  const result = await query
  if (!result || result.error) {
    throw result?.error || new Error('No response from database')
  }
  return result.data
}

export async function persistOrder(client, { order, customer, ingredients, products, coupon }) {
  if (customer) {
    await requireQuery(client.from('customers').upsert({
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      password_hash: customer.pass,
      points: customer.points,
      role: customer.role,
      needs_password_change: Boolean(customer.needsPasswordChange),
    }).select('id').single())
  }

  const notes = [
    order.note,
    order.address ? `📍 العنوان: ${order.address}` : null,
    order.deliveryZone?.name ? `🏷️ النطاق: ${order.deliveryZone.name}` : null,
    order.mapLink ? `🗺️ قوقل ماب: ${order.mapLink}` : null,
  ].filter(Boolean).join('\n')

  // Let the database assign the number, including when two devices order together.
  const saved = await requireQuery(client.from('orders').insert({
    id: order.id,
    customer_id: customer?.id || null,
    customer_name: order.name,
    customer_phone: order.phone,
    order_type: order.type,
    table_number: order.table || null,
    items: order.items,
    subtotal: order.subtotal,
    discount: order.discount,
    points_discount: order.pointsDiscount,
    points_used: order.pointsUsed,
    delivery_fee: order.deliveryFee,
    total: order.total,
    coupon_code: order.coupon,
    payment_method: order.paymentMethod,
    status: order.status,
    points_earned: order.pointsEarned,
    notes: notes || null,
  }).select('id, order_number, created_at').single())

  const updates = [
    ...ingredients.map((ing) => requireQuery(client.from('ingredients')
      .update({ stock: ing.stock }).eq('id', ing.id).select('id').single())),
    ...products.map((product) => requireQuery(client.from('products')
      .update({ stock: product.stock }).eq('id', product.id).select('id').single())),
  ]
  if (customer) {
    updates.push(requireQuery(client.from('customers').update({
      points: Math.max(0, customer.points - order.pointsUsed + order.pointsEarned),
    }).eq('id', customer.id).select('id').single()))
  }
  if (coupon) {
    updates.push(requireQuery(client.from('coupons').update({ uses: coupon.uses + 1 })
      .eq('id', coupon.id).select('id').single()))
  }

  // The order is already saved: an inventory failure must not invite a duplicate order.
  const results = await Promise.allSettled(updates)
  const failures = results.filter((result) => result.status === 'rejected')
  failures.forEach((result) => console.error('Order follow-up sync failed:', result.reason))
  return { ...saved, hasSyncWarning: failures.length > 0 }
}
