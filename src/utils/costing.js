/**
 * محرك حساب التكاليف وتحويل الوحدات وهيكلة الوصفات (مواد خام + نصف مصنّعة + منتجات)
 */

export const UNITS = ['جرام', 'كجم', 'مل', 'لتر', 'حبة']

export const roundQty = (n) => Math.round((Number(n) || 0) * 10000) / 10000
export const roundCost = (n) => Math.round((Number(n) || 0) * 100) / 100

/**
 * يرجع الوحدات المتوافقة مع وحدة المخزون الأساسية
 */
export function getCompatibleUnits(unit) {
  if (unit === 'جرام' || unit === 'كجم') return ['جرام', 'كجم']
  if (unit === 'مل' || unit === 'لتر') return ['مل', 'لتر']
  if (unit === 'حبة') return ['حبة']
  return unit ? [unit] : ['جرام']
}

/**
 * تحويل الكمية بين الوحدات المتوافقة (جرام <-> كجم، مل <-> لتر)
 */
export function convertUnit(amount, fromUnit, toUnit) {
  const val = Number(amount) || 0
  if (!fromUnit || !toUnit || fromUnit === toUnit) return val
  if (fromUnit === 'كجم' && toUnit === 'جرام') return roundQty(val * 1000)
  if (fromUnit === 'جرام' && toUnit === 'كجم') return roundQty(val / 1000)
  if (fromUnit === 'لتر' && toUnit === 'مل') return roundQty(val * 1000)
  if (fromUnit === 'مل' && toUnit === 'لتر') return roundQty(val / 1000)
  return val
}

/**
 * توحيد بنية الوصفة مع التوافق الكامل مع الصيغة القديمة { ingredientId, amount }
 */
export function normalizeRecipe(recipe = []) {
  if (!Array.isArray(recipe)) return []
  return recipe
    .map((item) => {
      if (!item) return null
      const id = String(item.id || item.ingredientId || '').trim()
      if (!id) return null
      return {
        type: item.type === 'prep' ? 'prep' : 'ingredient',
        id,
        amount: Number(item.amount) || 0,
        unit: item.unit || '',
      }
    })
    .filter(Boolean)
}

/**
 * تكلفة الوحدة الأساسية من المادة الخام (سعر العبوة ÷ حجم العبوة، أو costPerUnit كاحتياط)
 */
export function ingredientUnitCost(ing) {
  if (!ing) return 0
  const pkgSize = Number(ing.packageSize) || 0
  const pkgPrice = Number(ing.packagePrice)
  if (pkgSize > 0 && Number.isFinite(pkgPrice) && pkgPrice >= 0) {
    return pkgPrice / pkgSize
  }
  return Math.max(0, Number(ing.costPerUnit) || 0)
}

/**
 * إجمالي تكلفة تحضير دفعة واحدة من المادة نصف المصنّعة
 */
export function prepBatchCost(prep, ingredients = []) {
  if (!prep) return 0
  const ingMap = new Map((ingredients || []).map((i) => [String(i.id), i]))
  const items = normalizeRecipe(prep.items)
  let total = 0
  for (const item of items) {
    if (item.type !== 'ingredient') continue
    const ing = ingMap.get(item.id)
    if (!ing) continue
    const inStockUnit = convertUnit(item.amount, item.unit || ing.unit, ing.unit)
    total += inStockUnit * ingredientUnitCost(ing)
  }
  return total
}

/**
 * تكلفة الوحدة الواحدة (جرام / مل / حبة) من المادة نصف المصنّعة
 */
export function prepUnitCost(prep, ingredients = []) {
  if (!prep) return 0
  const yieldAmt = Number(prep.yieldAmount) || 0
  if (yieldAmt <= 0) return 0
  return prepBatchCost(prep, ingredients) / yieldAmt
}

/**
 * بناء شجرة التكلفة التفصيلية لوصفة منتج (مواد خام + نصف مصنّعة مع تفصيل الخامات بداخلها)
 */
export function buildCostTree(recipe = [], { ingredients = [], preparations = [] } = {}) {
  const ingMap = new Map((ingredients || []).map((i) => [String(i.id), i]))
  const prepMap = new Map((preparations || []).map((p) => [String(p.id), p]))
  const normalized = normalizeRecipe(recipe)

  let totalCost = 0
  const items = normalized.map((item) => {
    if (item.type === 'prep') {
      const prep = prepMap.get(item.id)
      const yieldUnit = prep?.yieldUnit || 'جرام'
      const displayUnit = item.unit || yieldUnit
      const requiredInStockUnit = convertUnit(item.amount, displayUnit, yieldUnit)
      const unitCost = prepUnitCost(prep, ingredients)
      const cost = requiredInStockUnit * unitCost
      totalCost += cost

      const yieldAmt = Number(prep?.yieldAmount) || 0
      const ratio = yieldAmt > 0 ? requiredInStockUnit / yieldAmt : 0
      const children = normalizeRecipe(prep?.items).map((child) => {
        const ing = ingMap.get(child.id)
        const stockUnit = ing?.unit || 'جرام'
        const childDisplayUnit = child.unit || stockUnit
        const childInStockUnit = convertUnit(child.amount, childDisplayUnit, stockUnit)
        const scaledDisplayAmount = roundQty(child.amount * ratio)
        const scaledStockAmount = childInStockUnit * ratio
        const childCost = scaledStockAmount * ingredientUnitCost(ing)
        return {
          id: child.id,
          name: ing?.name || 'مكون غير معروف',
          amount: scaledDisplayAmount,
          unit: childDisplayUnit,
          cost: roundCost(childCost),
          rawCost: childCost,
        }
      })

      return {
        type: 'prep',
        id: item.id,
        name: prep?.name || 'خليط غير معروف',
        amount: item.amount,
        unit: displayUnit,
        cost: roundCost(cost),
        rawCost: cost,
        children,
      }
    }

    const ing = ingMap.get(item.id)
    const stockUnit = ing?.unit || 'جرام'
    const displayUnit = item.unit || stockUnit
    const requiredInStockUnit = convertUnit(item.amount, displayUnit, stockUnit)
    const cost = requiredInStockUnit * ingredientUnitCost(ing)
    totalCost += cost

    return {
      type: 'ingredient',
      id: item.id,
      name: ing?.name || 'مكون غير معروف',
      amount: item.amount,
      unit: displayUnit,
      cost: roundCost(cost),
      rawCost: cost,
      children: [],
    }
  })

  return {
    totalCost: roundCost(totalCost),
    rawTotalCost: totalCost,
    items,
  }
}
