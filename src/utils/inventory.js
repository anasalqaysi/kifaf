/**
 * منطق إدارة المخزون المتقدم للمقاهي والمخابز (الوصفات، المواد الخام، ونسب الاستهلاك)
 */

/**
 * حساب تفاصيل استهلاك المكونات لمنتج معين بناءً على الكمية المطلوبة
 * @param {Array} recipe قائمة مكونات الوصفة [{ ingredientId, amount }]
 * @param {number} quantity الكمية المراد تحضيرها أو بيعها (مثلاً: 1 قطعة كيك، 5 قطع...)
 * @param {Array} ingredients قائمة المواد الخام المتوفرة في المخزون
 * @returns {Object} تفاصيل الاستهلاك لكل مكون وهل المخزون كافٍ
 */
export function calculateRecipeConsumption(recipe = [], quantity = 1, ingredients = []) {
  const qty = Math.max(0, Number(quantity) || 0)
  const ingMap = new Map((ingredients || []).map((i) => [i.id, i]))

  const items = (recipe || []).map((item) => {
    const ing = ingMap.get(item.ingredientId)
    const requiredPerUnit = Number(item.amount) || 0
    const totalRequired = Math.round(requiredPerUnit * qty * 100) / 100
    const currentStock = ing ? Number(ing.stock) || 0 : 0
    const remainingStock = Math.round((currentStock - totalRequired) * 100) / 100
    const isSufficient = currentStock >= totalRequired
    const shortage = isSufficient ? 0 : Math.round((totalRequired - currentStock) * 100) / 100

    return {
      ingredientId: item.ingredientId,
      name: ing?.name || 'مكون غير معروف',
      unit: ing?.unit || 'جرام',
      requiredPerUnit,
      totalRequired,
      currentStock,
      remainingStock: Math.max(0, remainingStock),
      deficit: remainingStock < 0 ? Math.abs(remainingStock) : 0,
      isSufficient,
      shortage,
    }
  })

  const isAllSufficient = items.every((i) => i.isSufficient)

  return {
    quantity: qty,
    items,
    isAllSufficient,
  }
}

/**
 * حساب الحد الأقصى للقطع/الحصص التي يمكن تحضيرها من المنتج بناءً على المخزون الحالي لمكوناته
 * @param {Array} recipe قائمة مكونات الوصفة
 * @param {Array} ingredients قائمة المواد الخام
 * @returns {{ maxServings: number, limitingIngredient: Object|null }}
 */
export function getMaxServings(recipe = [], ingredients = []) {
  if (!recipe || recipe.length === 0) {
    return { maxServings: Infinity, limitingIngredient: null }
  }

  const ingMap = new Map((ingredients || []).map((i) => [i.id, i]))
  let minServings = Infinity
  let limiting = null

  for (const item of recipe) {
    const amount = Number(item.amount) || 0
    if (amount <= 0) continue

    const ing = ingMap.get(item.ingredientId)
    const stock = ing ? Number(ing.stock) || 0 : 0
    const possible = Math.floor(stock / amount)

    if (possible < minServings) {
      minServings = possible
      limiting = {
        id: item.ingredientId,
        name: ing?.name || 'مكون مجهول',
        unit: ing?.unit || 'جرام',
        stock,
        requiredPerUnit: amount,
      }
    }
  }

  return {
    maxServings: minServings === Infinity ? 0 : Math.max(0, minServings),
    limitingIngredient: limiting,
  }
}

/**
 * خصم المواد الخام في المخزون بناءً على استهلاك وصفة معينة مضروبة في الكمية
 * @param {Array} ingredients قائمة المواد الخام الحالية
 * @param {Array} recipe قائمة مكونات الصنف
 * @param {number} quantity الكمية المستهلكة
 * @returns {Array} قائمة المواد الخام بعد الخصم
 */
export function deductRecipeFromIngredients(ingredients = [], recipe = [], quantity = 1) {
  const qty = Math.max(0, Number(quantity) || 0)
  if (!recipe || recipe.length === 0 || qty <= 0) return ingredients

  const usageMap = new Map()
  for (const r of recipe) {
    const amt = Number(r.amount) || 0
    if (amt > 0) {
      usageMap.set(r.ingredientId, (usageMap.get(r.ingredientId) || 0) + amt * qty)
    }
  }

  return ingredients.map((ing) => {
    const used = usageMap.get(ing.id)
    if (!used) return ing
    const newStock = Math.max(0, Math.round((Number(ing.stock) - used) * 100) / 100)
    return { ...ing, stock: newStock }
  })
}

/**
 * خصم المواد الخام لطلب كامل يحتوي على عدة منتجات بكميات مختلفة
 * @param {Array} ingredients قائمة المواد الخام
 * @param {Array} orderItems قائمة أصناف الطلب [{ id, qty, ... }]
 * @param {Array} products قائمة المنتجات التي تحتوي على وصفاتها
 * @returns {Array} قائمة المواد الخام المحدثة
 */
export function deductOrderIngredients(ingredients = [], orderItems = [], products = []) {
  if (!orderItems || orderItems.length === 0) return ingredients
  const prodMap = new Map((products || []).map((p) => [p.id, p]))

  let currentIngs = [...ingredients]
  for (const item of orderItems) {
    const prod = prodMap.get(item.id)
    if (prod && prod.recipe && prod.recipe.length > 0) {
      currentIngs = deductRecipeFromIngredients(currentIngs, prod.recipe, item.qty)
    }
  }

  return currentIngs
}
