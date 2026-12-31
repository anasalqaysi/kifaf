/**
 * أدوات مساعدة للوصفات المستقلة، خصومات المنتجات، وإضافات العملاء
 */

/**
 * إرجاع قائمة مكونات وصفة المنتج:
 * - إذا كان المنتج مرتبطاً بوصفة حية من مكتبة الوصفات (`recipeId`) تُستخدم مقادير تلك الوصفة دائماً.
 * - إذا لم يكن مرتبطاً (أو في البيانات القديمة) تُستخدم `product.recipe` المباشرة.
 */
export function resolveProductRecipe(product, recipes = []) {
  if (!product) return []
  if (product.recipeId) {
    const linked = (recipes || []).find((r) => String(r.id) === String(product.recipeId))
    if (linked) return Array.isArray(linked.items) ? linked.items : []
  }
  return Array.isArray(product.recipe) ? product.recipe : []
}

/**
 * إرجاع كائن الوصفة المرتبطة بالمنتج (إن وجدت في المكتبة)
 */
export function findLinkedRecipe(product, recipes = []) {
  if (!product?.recipeId) return null
  return (recipes || []).find((r) => String(r.id) === String(product.recipeId)) || null
}

/**
 * حساب السعر الفعلي للمنتج بعد تطبيق الخصم الاختياري (نسبة % أو مبلغ ثابت)
 */
export function getEffectiveProductPrice(product) {
  const basePrice = Math.max(0, Number(product?.price) || 0)
  const discountType = product?.discountType || 'none'
  const rawDiscount = Math.max(0, Number(product?.discountValue) || 0)

  let discountAmount = 0
  if (discountType === 'percent' && rawDiscount > 0) {
    const pct = Math.min(100, rawDiscount)
    discountAmount = Math.round(((basePrice * pct) / 100) * 100) / 100
  } else if (discountType === 'fixed' && rawDiscount > 0) {
    discountAmount = Math.min(basePrice, Math.round(rawDiscount * 100) / 100)
  }

  const finalPrice = Math.max(0, Math.round((basePrice - discountAmount) * 100) / 100)
  const hasDiscount = discountAmount > 0 && basePrice > 0
  const discountPercent = hasDiscount ? Math.round((discountAmount / basePrice) * 100) : 0

  return {
    basePrice,
    finalPrice,
    discountAmount,
    discountPercent,
    hasDiscount,
  }
}

/**
 * تطبيع مصفوفة إضافات المنتج لضمان سلامة القيم
 */
export function normalizeProductAddons(addons = []) {
  if (!Array.isArray(addons)) return []
  return addons
    .filter((a) => a && String(a.name || '').trim())
    .map((a, idx) => ({
      id: String(a.id || `addon_${idx + 1}`),
      name: String(a.name).trim(),
      price: Math.max(0, Number(a.price) || 0),
      required: Boolean(a.required),
      singleSelect: Boolean(a.singleSelect),
      img: typeof a.img === 'string' ? a.img.trim() : '',
      linkType: a.linkType === 'ingredient' || a.linkType === 'prep' ? a.linkType : 'none',
      linkId: a.linkId ? String(a.linkId) : '',
      linkAmount: Math.max(0, Number(a.linkAmount) || 0),
      linkUnit: a.linkUnit || '',
      available: a.available === false ? false : true,
    }))
}

/**
 * استخراج عناصر الاستهلاك المخزني من الإضافات المختارة في الطلب (التي لها ربط بمادة خام أو نصف مصنّعة)
 */
export function getAddonRecipeItems(selectedAddons = []) {
  if (!Array.isArray(selectedAddons)) return []
  const items = []
  for (const a of selectedAddons) {
    if (!a) continue
    if ((a.linkType === 'ingredient' || a.linkType === 'prep') && a.linkId && Number(a.linkAmount) > 0) {
      items.push({
        type: a.linkType,
        id: String(a.linkId),
        amount: Number(a.linkAmount),
        unit: a.linkUnit || '',
      })
    }
  }
  return items
}

/**
 * مفتاح فريد لسطر السلة يجمع معرّف المنتج + الإضافات المختارة (للسماح بإضافة نفس المنتج بإضافات مختلفة)
 */
export function getCartLineKey(productId, selectedAddonIds = []) {
  const cleanIds = Array.isArray(selectedAddonIds)
    ? [...new Set(selectedAddonIds.map((id) => String(id)).filter(Boolean))].sort()
    : []
  if (cleanIds.length === 0) return String(productId)
  return `${productId}__${cleanIds.join(',')}`
}

/**
 * حساب سعر الوحدة لسطر في السلة (سعر المنتج بعد الخصم + مجموع أسعار الإضافات المختارة)
 */
export function computeCartLineUnitPrice(product, selectedAddons = []) {
  const { finalPrice } = getEffectiveProductPrice(product)
  const addonsTotal = (selectedAddons || []).reduce((sum, a) => sum + Math.max(0, Number(a?.price) || 0), 0)
  return Math.round((finalPrice + addonsTotal) * 100) / 100
}
