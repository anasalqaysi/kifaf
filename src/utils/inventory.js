/**
 * منطق إدارة المخزون للمقاهي والمخابز (مواد خام + مواد نصف مصنّعة + منتجات جاهزة)
 */
import { convertUnit, normalizeRecipe, roundQty } from './costing.js'
import { resolveProductRecipe, getAddonRecipeItems } from './productHelpers.js'

/**
 * حساب الحد الأقصى للقطع/الحصص التي يمكن تحضيرها من وصفة بناءً على المخزون الحالي للمواد الخام ونصف المصنّعة
 */
export function getMaxServings(recipe = [], ingredients = [], preparations = []) {
  const normalized = normalizeRecipe(recipe)
  if (normalized.length === 0) {
    return { maxServings: Infinity, limitingIngredient: null }
  }

  const ingMap = new Map((ingredients || []).map((i) => [String(i.id), i]))
  const prepMap = new Map((preparations || []).map((p) => [String(p.id), p]))

  // تجميع الاحتياج لنفس المكون في حال تكراره أو اختلاف وحداته داخل نفس الوصفة
  const aggregated = new Map()
  for (const item of normalized) {
    if (item.amount <= 0) continue
    const key = `${item.type}:${item.id}`
    if (item.type === 'prep') {
      const prep = prepMap.get(item.id)
      const stockUnit = prep?.yieldUnit || 'جرام'
      const need = convertUnit(item.amount, item.unit || stockUnit, stockUnit)
      if (need <= 0) continue
      const prev = aggregated.get(key) || {
        type: 'prep',
        id: item.id,
        name: prep?.name || 'مكون نصف مصنّع مجهول',
        unit: stockUnit,
        stock: prep ? Number(prep.stock) || 0 : 0,
        requiredPerUnit: 0,
      }
      prev.requiredPerUnit += need
      aggregated.set(key, prev)
    } else {
      const ing = ingMap.get(item.id)
      const stockUnit = ing?.unit || 'جرام'
      const need = convertUnit(item.amount, item.unit || stockUnit, stockUnit)
      if (need <= 0) continue
      const prev = aggregated.get(key) || {
        type: 'ingredient',
        id: item.id,
        name: ing?.name || 'مكون مجهول',
        unit: stockUnit,
        stock: ing ? Number(ing.stock) || 0 : 0,
        requiredPerUnit: 0,
      }
      prev.requiredPerUnit += need
      aggregated.set(key, prev)
    }
  }

  if (aggregated.size === 0) {
    return { maxServings: 0, limitingIngredient: null }
  }

  let minServings = Infinity
  let limiting = null

  for (const entry of aggregated.values()) {
    const possible = Math.floor(entry.stock / entry.requiredPerUnit)
    if (possible < minServings) {
      minServings = possible
      limiting = entry
    }
  }

  return {
    maxServings: minServings === Infinity ? 0 : Math.max(0, minServings),
    limitingIngredient: limiting,
  }
}

/**
 * حساب أقصى عدد دفعات يمكن تحضيره من مادة نصف مصنّعة بناءً على مخزون المواد الخام
 */
export function getMaxPrepBatches(prep, ingredients = []) {
  const items = normalizeRecipe(prep?.items || []).filter((i) => i.type === 'ingredient')
  if (items.length === 0) {
    return { maxServings: 0, limitingIngredient: null }
  }
  return getMaxServings(items, ingredients, [])
}

/**
 * خصم المواد الخام في المخزون بناءً على استهلاك وصفة خام مضروبة في الكمية
 */
export function deductRecipeFromIngredients(ingredients = [], recipe = [], quantity = 1) {
  const qty = Math.max(0, Number(quantity) || 0)
  const normalized = normalizeRecipe(recipe).filter((r) => r.type === 'ingredient')
  if (normalized.length === 0 || qty <= 0) return ingredients

  const ingMap = new Map((ingredients || []).map((i) => [String(i.id), i]))
  const usageMap = new Map()
  for (const r of normalized) {
    const ing = ingMap.get(r.id)
    if (!ing || r.amount <= 0) continue
    const inStockUnit = convertUnit(r.amount, r.unit || ing.unit, ing.unit)
    if (inStockUnit > 0) {
      usageMap.set(r.id, (usageMap.get(r.id) || 0) + inStockUnit * qty)
    }
  }

  return ingredients.map((ing) => {
    const used = usageMap.get(String(ing.id))
    if (!used) return ing
    const newStock = Math.max(0, roundQty((Number(ing.stock) || 0) - used))
    return { ...ing, stock: newStock }
  })
}

/**
 * خصم مخزون طلب كامل:
 * - المنتجات ذات الوصفة: تخصم من المواد الخام (ingredients) ونصف المصنّعة (preparations) دون المساس بمخزون المنتج الجاهز
 * - المنتجات بدون وصفة: تخصم من مخزون المنتج الجاهز (products.stock)
 */
export function deductOrderStock({ ingredients = [], preparations = [], recipes = [], orderItems = [], products = [] }) {
  if (!orderItems || orderItems.length === 0) {
    return { ingredients, preparations, products }
  }

  const prodMap = new Map((products || []).map((p) => [String(p.id), p]))
  const ingMap = new Map((ingredients || []).map((i) => [String(i.id), i]))
  const prepMap = new Map((preparations || []).map((p) => [String(p.id), p]))

  const ingUsage = new Map()
  const prepUsage = new Map()
  const prodUsage = new Map()

  const applyParts = (parts, qty) => {
    for (const part of parts) {
      if (part.amount <= 0) continue
      if (part.type === 'prep') {
        const prep = prepMap.get(part.id)
        const unit = prep?.yieldUnit || 'جرام'
        const need = convertUnit(part.amount, part.unit || unit, unit) * qty
        if (need > 0) prepUsage.set(part.id, (prepUsage.get(part.id) || 0) + need)
      } else {
        const ing = ingMap.get(part.id)
        const unit = ing?.unit || 'جرام'
        const need = convertUnit(part.amount, part.unit || unit, unit) * qty
        if (need > 0) ingUsage.set(part.id, (ingUsage.get(part.id) || 0) + need)
      }
    }
  }

  for (const item of orderItems) {
    const qty = Math.max(0, Number(item.qty) || 0)
    if (qty <= 0) continue
    const prod = prodMap.get(String(item.id))
    if (!prod) continue

    const recipe = normalizeRecipe(resolveProductRecipe(prod, recipes))
    if (recipe.length > 0) {
      applyParts(recipe, qty)
    } else {
      prodUsage.set(String(prod.id), (prodUsage.get(String(prod.id)) || 0) + qty)
    }

    const addonParts = normalizeRecipe(getAddonRecipeItems(item.addons || []))
    if (addonParts.length > 0) {
      applyParts(addonParts, qty)
    }
  }

  const nextIngredients = ingredients.map((ing) => {
    const used = ingUsage.get(String(ing.id))
    if (!used) return ing
    return { ...ing, stock: Math.max(0, roundQty((Number(ing.stock) || 0) - used)) }
  })

  const nextPreparations = preparations.map((prep) => {
    const used = prepUsage.get(String(prep.id))
    if (!used) return prep
    return { ...prep, stock: Math.max(0, roundQty((Number(prep.stock) || 0) - used)) }
  })

  const nextProducts = products.map((p) => {
    const used = prodUsage.get(String(p.id))
    if (!used) return p
    return { ...p, stock: Math.max(0, (Number(p.stock) || 0) - used) }
  })

  return {
    ingredients: nextIngredients,
    preparations: nextPreparations,
    products: nextProducts,
  }
}
