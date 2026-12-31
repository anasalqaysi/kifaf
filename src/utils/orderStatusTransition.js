import { convertUnit, normalizeRecipe, roundQty } from './costing.js'
import { deductOrderStock } from './inventory.js'
import { resolveProductRecipe, getAddonRecipeItems } from './productHelpers.js'

const CANCELLED = 'ملغي'

/**
 * يحسب آثار تغيير حالة الطلب (النقاط والمخزون) كدالة صافية بدون أي كتابة للشبكة،
 * حتى لا تتكرر الكتابات داخل مُحدِّث حالة React وتبقى النتيجة قابلة للاختبار.
 */
export function computeStatusTransition(
  order,
  nextStatus,
  { customers = [], products = [], ingredients = [], preparations = [], recipes = [] } = {}
) {
  const result = {
    orderPatch: { status: nextStatus },
    customerUpdate: null,
    productUpdates: [],
    ingredientUpdates: [],
    preparationUpdates: [],
  }
  if (!order || order.status === nextStatus) return result

  const cancelling = nextStatus === CANCELLED && order.status !== CANCELLED
  const restoring = order.status === CANCELLED && nextStatus !== CANCELLED
  const completing = nextStatus === 'مكتمل' && order.status !== CANCELLED
  const customer = order.customerId ? customers.find((c) => c.id === order.customerId) : null

  if (!cancelling && !restoring) {
    if (completing && order.pointsCredited === false) {
      const earned = Math.max(0, Number(order.pointsEarned) || 0)
      if (customer && earned > 0) {
        result.customerUpdate = { id: customer.id, points: (Number(customer.points) || 0) + earned }
        result.orderPatch.pointsCredited = true
      }
    }
    return result
  }

  if (cancelling) {
    const shouldReverseEarned = order.pointsCredited !== false
    if (customer) {
      const currentPts = Number(customer.points) || 0
      const refundedUsed = Number(order.pointsUsed) || 0
      const earnedToReverse = shouldReverseEarned ? (Number(order.pointsEarned) || 0) : 0
      const updatedPoints = Math.max(0, currentPts + refundedUsed - earnedToReverse)
      result.orderPatch.actualPointsDeducted = Math.max(0, currentPts + refundedUsed - updatedPoints)
      result.customerUpdate = { id: customer.id, points: updatedPoints }
    }
    result.orderPatch.pointsCredited = false

    const prodMap = new Map((products || []).map((p) => [String(p.id), p]))
    const ingMap = new Map((ingredients || []).map((i) => [String(i.id), i]))
    const prepMap = new Map((preparations || []).map((p) => [String(p.id), p]))

    const prodRestoreMap = new Map()
    const ingRestoreMap = new Map()
    const prepRestoreMap = new Map()

    const restoreParts = (parts, qty) => {
      for (const part of parts) {
        if (part.amount <= 0) continue
        if (part.type === 'prep') {
          const prep = prepMap.get(part.id)
          const unit = prep?.yieldUnit || 'جرام'
          const restore = convertUnit(part.amount, part.unit || unit, unit) * qty
          if (restore > 0) prepRestoreMap.set(part.id, (prepRestoreMap.get(part.id) || 0) + restore)
        } else {
          const ing = ingMap.get(part.id)
          const unit = ing?.unit || 'جرام'
          const restore = convertUnit(part.amount, part.unit || unit, unit) * qty
          if (restore > 0) ingRestoreMap.set(part.id, (ingRestoreMap.get(part.id) || 0) + restore)
        }
      }
    }

    for (const item of order.items || []) {
      const qty = Math.max(0, Number(item.qty) || 0)
      if (qty <= 0) continue
      const prod = prodMap.get(String(item.id))
      if (!prod) continue

      const recipe = normalizeRecipe(resolveProductRecipe(prod, recipes))
      if (recipe.length > 0) {
        restoreParts(recipe, qty)
      } else {
        prodRestoreMap.set(String(prod.id), (prodRestoreMap.get(String(prod.id)) || 0) + qty)
      }

      const addonParts = normalizeRecipe(getAddonRecipeItems(item.addons || []))
      if (addonParts.length > 0) {
        restoreParts(addonParts, qty)
      }
    }

    for (const p of products) {
      const restored = prodRestoreMap.get(String(p.id)) || 0
      if (restored) result.productUpdates.push({ id: p.id, stock: (Number(p.stock) || 0) + restored })
    }
    for (const ing of ingredients) {
      const restored = ingRestoreMap.get(String(ing.id)) || 0
      if (restored) {
        result.ingredientUpdates.push({ id: ing.id, stock: roundQty((Number(ing.stock) || 0) + restored) })
      }
    }
    for (const prep of preparations) {
      const restored = prepRestoreMap.get(String(prep.id)) || 0
      if (restored) {
        result.preparationUpdates.push({ id: prep.id, stock: roundQty((Number(prep.stock) || 0) + restored) })
      }
    }
    return result
  }

  // إعادة تفعيل طلب ملغي: إعادة خصم النقاط والمخزون
  const hasDeductionRecord = order.actualPointsDeducted !== undefined && order.actualPointsDeducted !== null
  const earnedToRestore = nextStatus === 'مكتمل'
    ? Math.max(hasDeductionRecord ? Number(order.actualPointsDeducted) : 0, Number(order.pointsEarned) || 0)
    : (hasDeductionRecord ? Number(order.actualPointsDeducted) : 0)
  if (customer) {
    const currentPts = Number(customer.points) || 0
    const usedToReapply = Number(order.pointsUsed) || 0
    result.customerUpdate = { id: customer.id, points: Math.max(0, currentPts - usedToReapply + earnedToRestore) }
  }
  if (nextStatus === 'مكتمل' && earnedToRestore > 0) {
    result.orderPatch.pointsCredited = true
  }
  result.orderPatch.actualPointsDeducted = undefined

  const next = deductOrderStock({
    ingredients,
    preparations,
    recipes,
    orderItems: order.items || [],
    products,
  })
  next.products.forEach((p, idx) => {
    if (p.stock !== products[idx]?.stock) result.productUpdates.push({ id: p.id, stock: p.stock })
  })
  next.ingredients.forEach((ing, idx) => {
    if (ing.stock !== ingredients[idx]?.stock) result.ingredientUpdates.push({ id: ing.id, stock: ing.stock })
  })
  next.preparations.forEach((prep, idx) => {
    if (prep.stock !== preparations[idx]?.stock) result.preparationUpdates.push({ id: prep.id, stock: prep.stock })
  })
  return result
}
