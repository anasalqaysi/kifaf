import { deductOrderIngredients } from './inventory.js'

const CANCELLED = 'ملغي'

const sumItemQty = (items = []) => {
  const map = new Map()
  for (const item of items) {
    map.set(item.id, (map.get(item.id) || 0) + (Number(item.qty) || 0))
  }
  return map
}

/**
 * يحسب آثار تغيير حالة الطلب (النقاط والمخزون) كدالة صافية بدون أي كتابة للشبكة،
 * حتى لا تتكرر الكتابات داخل مُحدِّث حالة React وتبقى النتيجة قابلة للاختبار.
 */
export function computeStatusTransition(order, nextStatus, { customers = [], products = [], ingredients = [] } = {}) {
  const result = { orderPatch: { status: nextStatus }, customerUpdate: null, productUpdates: [], ingredientUpdates: [] }
  if (!order || order.status === nextStatus) return result

  const cancelling = nextStatus === CANCELLED && order.status !== CANCELLED
  const restoring = order.status === CANCELLED && nextStatus !== CANCELLED
  if (!cancelling && !restoring) return result

  const itemQtyMap = sumItemQty(order.items)
  const customer = order.customerId ? customers.find((c) => c.id === order.customerId) : null

  if (cancelling) {
    if (customer) {
      const currentPts = Number(customer.points) || 0
      const refundedUsed = Number(order.pointsUsed) || 0
      const earnedToReverse = Number(order.pointsEarned) || 0
      const updatedPoints = Math.max(0, currentPts + refundedUsed - earnedToReverse)
      result.orderPatch.actualPointsDeducted = Math.max(0, currentPts + refundedUsed - updatedPoints)
      result.customerUpdate = { id: customer.id, points: updatedPoints }
    }
    for (const p of products) {
      const restored = itemQtyMap.get(p.id) || 0
      if (restored) result.productUpdates.push({ id: p.id, stock: (Number(p.stock) || 0) + restored })
    }
    const ingRestoreMap = new Map()
    for (const item of order.items || []) {
      const prod = products.find((p) => p.id === item.id)
      for (const part of prod?.recipe || []) {
        ingRestoreMap.set(part.ingredientId, (ingRestoreMap.get(part.ingredientId) || 0) + (Number(part.amount) || 0) * (Number(item.qty) || 0))
      }
    }
    for (const ing of ingredients) {
      const restored = ingRestoreMap.get(ing.id) || 0
      if (restored) {
        result.ingredientUpdates.push({ id: ing.id, stock: Math.round(((Number(ing.stock) || 0) + restored) * 100) / 100 })
      }
    }
    return result
  }

  // إعادة تفعيل طلب ملغي: إعادة خصم النقاط والمخزون
  if (customer) {
    const currentPts = Number(customer.points) || 0
    const usedToReapply = Number(order.pointsUsed) || 0
    const earnedToRestore = order.actualPointsDeducted !== undefined && order.actualPointsDeducted !== null
      ? Number(order.actualPointsDeducted)
      : (Number(order.pointsEarned) || 0)
    result.customerUpdate = { id: customer.id, points: Math.max(0, currentPts - usedToReapply + earnedToRestore) }
  }
  result.orderPatch.actualPointsDeducted = undefined
  for (const p of products) {
    const deducted = itemQtyMap.get(p.id) || 0
    if (deducted) result.productUpdates.push({ id: p.id, stock: Math.max(0, (Number(p.stock) || 0) - deducted) })
  }
  const nextIngredients = deductOrderIngredients(ingredients, order.items || [], products)
  nextIngredients.forEach((ing, idx) => {
    if (ing.stock !== ingredients[idx]?.stock) result.ingredientUpdates.push({ id: ing.id, stock: ing.stock })
  })
  return result
}
