import { supabase, isSupabaseConfigured } from '../supabase.js'
import { calculateOrderTotal, formatAmount } from '../utils/pricing.js'
import {
  calculateRecipeConsumption,
  deductRecipeFromIngredients,
  deductOrderIngredients,
} from '../utils/inventory.js'
import { persistOrder, requireQuery } from '../utils/orderPersistence.js'
import { uid, STATUSES, safeSb } from './helpers.js'

export function useOrderActions({
  db,
  user,
  isAdmin,
  cartLines,
  cartSubtotal,
  setCart,
  patch,
  notify,
  getProductAvailability,
  placingOrderRef,
  pendingStatusUpdatesRef,
}) {
  // ---------- Coupons ----------
  const applyCoupon = (code, subtotal) => {
    const c = db.coupons.find((x) => x.code.toLowerCase() === code.trim().toLowerCase() && x.active)
    if (!c) return { error: 'الكوبون غير صالح' }
    if (subtotal < c.minOrder) return { error: `الحد الأدنى للطلب ${formatAmount(c.minOrder)} ريال` }
    const discount = c.type === 'percent' ? (subtotal * c.value) / 100 : c.value
    return { coupon: c, discount: Math.min(discount, subtotal) }
  }

  // ---------- Orders ----------
  const placeOrder = async ({
    name,
    phone,
    type,
    note,
    coupon,
    couponDiscount: _couponDiscount,
    usePoints,
    table,
    paymentMethod = 'apple_pay',
    deliveryFee: customDeliveryFee,
    deliveryLocation = null,
    deliveryZone = null,
    address = '',
  }) => {
    if (placingOrderRef.current) throw new Error('جاري حفظ طلبك، يرجى الانتظار')
    if (!user) throw new Error('سجّل دخولك قبل تأكيد الطلب')
    if (!cartLines.length) throw new Error('سلتك فارغة، أضف منتجات قبل تأكيد الطلب')
    for (const line of cartLines) {
      const availability = getProductAvailability(line.p)
      if (line.p.active === false || line.qty <= 0 || line.qty > availability.maxServings) {
        throw new Error(`الكمية المطلوبة من ${line.p.name} غير متوفرة، عدّل السلة وحاول مجدداً`)
      }
    }
    const ingredientUse = new Map()
    for (const line of cartLines) {
      for (const part of line.p.recipe || []) {
        ingredientUse.set(part.ingredientId, (ingredientUse.get(part.ingredientId) || 0) + Number(part.amount) * line.qty)
      }
    }
    for (const [id, needed] of ingredientUse) {
      const ingredient = db.ingredients.find((item) => item.id === id)
      if (!ingredient || Number(ingredient.stock) < needed) {
        throw new Error('المخزون لا يكفي لجميع أصناف السلة، عدّل الكميات وحاول مجدداً')
      }
    }
    const s = db.settings
    const validatedCouponRes = coupon?.code ? applyCoupon(coupon.code, cartSubtotal) : null
    if (coupon?.code && validatedCouponRes?.error) {
      throw new Error(validatedCouponRes.error)
    }
    const effectiveCoupon = validatedCouponRes?.coupon || null
    const effectiveCouponDiscount = validatedCouponRes ? validatedCouponRes.discount : 0
    const { pointsDiscount, pointsUsed, deliveryFee, total } = calculateOrderTotal({
      subtotal: cartSubtotal,
      type,
      deliveryFee: customDeliveryFee,
      couponDiscount: effectiveCouponDiscount,
      points: user?.points || 0,
      usePoints,
      redeemPoints: s.redeemPoints,
      redeemValue: s.redeemValue,
    })
    const no = Math.max(1000, ...db.orders.map((o) => Number(o.no) || 0)) + 1
    const orderItems = cartLines.map((l) => ({ id: l.p.id, name: l.p.name, price: l.p.price, qty: l.qty, img: l.p.img }))

    const mapLink =
      deliveryLocation?.lat && deliveryLocation?.lng
        ? `https://maps.google.com/?q=${deliveryLocation.lat},${deliveryLocation.lng}`
        : null

    const order = {
      id: uid(),
      no,
      customerId: user?.id || null,
      name,
      phone,
      type,
      note,
      table,
      address,
      deliveryLocation,
      deliveryZone,
      mapLink,
      items: orderItems,
      subtotal: cartSubtotal,
      discount: effectiveCouponDiscount,
      pointsDiscount,
      pointsUsed,
      deliveryFee,
      coupon: effectiveCoupon?.code || null,
      total,
      status: 'جديد',
      pointsEarned: Math.floor(total * s.pointsPerRiyal),
      pointsCredited: true,
      paymentMethod,
      createdAt: Date.now(),
    }

    // خصم المواد الخام المستهلكة في الطلب بناءً على وصفة كل منتج
    const updatedIngredients = deductOrderIngredients(db.ingredients || [], orderItems, db.products)
    const changedIngredients = updatedIngredients.filter((ing, index) => ing.stock !== db.ingredients[index].stock)
    const changedProducts = cartLines.map((line) => ({
      ...line.p, stock: Math.max(0, line.p.stock - line.qty),
    }))
    placingOrderRef.current = true
    try {
      if (isSupabaseConfigured) {
        let saved
        try {
          saved = await persistOrder(supabase, {
            order, customer: user, ingredients: changedIngredients, products: changedProducts, coupon: effectiveCoupon,
          })
        } catch (error) {
          console.error('Order save failed:', error)
          throw new Error('تعذر تأكيد حفظ الطلب. سلتك محفوظة، تحقق من اتصالك وحاول مجدداً')
        }
        order.no = saved.order_number
        order.createdAt = new Date(saved.created_at).getTime()
        order.hasSyncWarning = saved.hasSyncWarning
      }

      patch((d) => ({
        orders: [order, ...d.orders.filter((o) => o.id !== order.id)],
        ingredients: d.ingredients.map((ing) => {
          const changed = changedIngredients.find((item) => item.id === ing.id)
          return changed ? { ...ing, stock: changed.stock } : ing
        }),
        products: d.products.map((p) => {
          const changed = changedProducts.find((item) => item.id === p.id)
          return changed ? { ...p, stock: changed.stock } : p
        }),
        coupons: d.coupons.map((c) => (effectiveCoupon && c.id === effectiveCoupon.id ? { ...c, uses: c.uses + 1 } : c)),
        customers: d.customers.map((c) => (c.id === user.id ? { ...c, points: Math.max(0, user.points - pointsUsed + order.pointsEarned) } : c)),
      }))
      setCart([])
      return order
    } finally {
      placingOrderRef.current = false
    }
  }

  // ---------- Batch Production / Kitchen Baking ----------
  const produceProductBatch = (productId, qty) => {
    if (!isAdmin) return { error: 'غير مصرح بهذه العملية' }
    const quantity = Math.max(1, Number(qty) || 1)
    const p = db.products.find((x) => x.id === productId)
    if (!p) return { error: 'المنتج غير موجود' }

    const recipe = p.recipe || []
    if (recipe.length === 0) {
      patch((d) => ({
        products: d.products.map((x) => (x.id === productId ? { ...x, stock: (Number(x.stock) || 0) + quantity } : x)),
      }))
      if (isSupabaseConfigured && supabase) {
        safeSb(supabase.from('products').update({ stock: (Number(p.stock) || 0) + quantity }).eq('id', productId))
      }
      notify(`تمت إضافة ${quantity} قطعة إلى مخزون ${p.name}`)
      return { success: true }
    }

    const consumption = calculateRecipeConsumption(recipe, quantity, db.ingredients)
    if (!consumption.isAllSufficient) {
      const shortItem = consumption.items.find((i) => !i.isSufficient)
      return {
        error: `المخزون غير كافٍ: يحتاج ${shortItem?.name} إلى ${shortItem?.totalRequired} ${shortItem?.unit} (المتوفر: ${shortItem?.currentStock} ${shortItem?.unit})`,
      }
    }

    const newIngs = deductRecipeFromIngredients(db.ingredients, recipe, quantity)
    const newProds = db.products.map((x) => (x.id === productId ? { ...x, stock: (Number(x.stock) || 0) + quantity } : x))

    patch(() => ({ ingredients: newIngs, products: newProds }))

    if (isSupabaseConfigured) {
      newIngs.forEach((ing) => safeSb(supabase.from('ingredients').update({ stock: ing.stock }).eq('id', ing.id)))
      safeSb(supabase.from('products').update({ stock: (Number(p.stock) || 0) + quantity }).eq('id', productId))
    }

    notify(`تم تحضير ${quantity} قطعة من ${p.name} وخصم المواد الخام من المخزون بنجاح`)
    return { success: true }
  }

  const consumeIngredientsDirectly = (productId, qty) => {
    if (!isAdmin) return { error: 'غير مصرح بهذه العملية' }
    const quantity = Math.max(1, Number(qty) || 1)
    const p = db.products.find((x) => x.id === productId)
    if (!p) return { error: 'المنتج غير موجود' }

    const recipe = p.recipe || []
    if (recipe.length === 0) return { error: 'هذا المنتج ليس له وصفة مكونات محددة' }

    const consumption = calculateRecipeConsumption(recipe, quantity, db.ingredients)
    if (!consumption.isAllSufficient) {
      const shortItem = consumption.items.find((i) => !i.isSufficient)
      return {
        error: `المخزون غير كافٍ: يحتاج ${shortItem?.name} إلى ${shortItem?.totalRequired} ${shortItem?.unit} (المتوفر: ${shortItem?.currentStock} ${shortItem?.unit})`,
      }
    }

    const newIngs = deductRecipeFromIngredients(db.ingredients, recipe, quantity)
    patch(() => ({ ingredients: newIngs }))

    if (isSupabaseConfigured) {
      newIngs.forEach((ing) => safeSb(supabase.from('ingredients').update({ stock: ing.stock }).eq('id', ing.id)))
    }

    notify(`تم خصم استهلاك ${quantity} قطعة من ${p.name} من مخزون المواد الخام`)
    return { success: true }
  }

  const whatsappLink = (o) => {
    const typeLbl = { pickup: 'استلام من المقهى', delivery: 'توصيل' }[o.type] || 'استلام من المقهى'
    const lines = [
      `*طلب جديد #${o.no} — ${db.settings.name}*`,
      '',
      ...o.items.map((i) => `• ${i.name} × ${i.qty} = ${formatAmount(i.price * i.qty)} ريال`),
      '',
      `المجموع: ${formatAmount(o.subtotal)} ريال`,
      o.discount ? `خصم الكوبون (${o.coupon}): -${formatAmount(o.discount)} ريال` : null,
      o.pointsDiscount ? `خصم النقاط: -${formatAmount(o.pointsDiscount)} ريال` : null,
      o.deliveryFee ? `رسوم التوصيل: ${formatAmount(o.deliveryFee)} ريال` : null,
      `*الإجمالي: ${formatAmount(o.total)} ريال*`,
      '',
      `الاسم: ${o.name}`,
      `الجوال: ${o.phone}`,
      `نوع الطلب: ${typeLbl}`,
      o.type === 'delivery' && o.deliveryZone?.name ? `نطاق التوصيل: ${o.deliveryZone.name}` : null,
      o.type === 'delivery' && o.address ? `العنوان: ${o.address}` : null,
      o.type === 'delivery' && o.mapLink ? `الموقع على الخريطة: ${o.mapLink}` : null,
      o.note ? `ملاحظات: ${o.note}` : null,
    ].filter((x) => x !== null)
    return `https://wa.me/${db.settings.whatsapp}?text=${encodeURIComponent(lines.join('\n'))}`
  }

  const setOrderStatus = async (id, status) => {
    const original = db.orders.find((o) => o.id === id)
    if (!isAdmin || !original || !STATUSES.includes(status)) return false
    if (original.status === status) return true
    if (pendingStatusUpdatesRef.current[id]?.saving) {
      notify('جاري حفظ حالة الطلب، يرجى الانتظار')
      return false
    }
    // Keep the displayed state unchanged until the server confirms the write.
    pendingStatusUpdatesRef.current[id] = { status: original.status, timestamp: Date.now(), saving: true }
    if (isSupabaseConfigured) {
      try {
        await requireQuery(supabase.from('orders').update({ status }).eq('id', id).select('id').single())
      } catch (error) {
        console.error('Order status save failed:', error)
        delete pendingStatusUpdatesRef.current[id]
        notify('تعذر حفظ حالة الطلب، بقيت الحالة السابقة. حاول مجدداً')
        return false
      }
    }
    // قفل الحالة مؤقتاً في الذاكرة المحلية لمنع التراجع عنها أثناء المزامنة
    const pending = { status, timestamp: Date.now(), saving: false }
    pendingStatusUpdatesRef.current[id] = pending

    patch((d) => {
      const o = d.orders.find((x) => x.id === id)
      if (!o || o.status === status) return {}
      let customers = d.customers
      let products = d.products
      let ingredients = d.ingredients
      let orderPatch = { status }

      if (status === 'ملغي' && o.status !== 'ملغي') {
        if (o.customerId) {
          const targetCust = d.customers.find((c) => c.id === o.customerId)
          const currentPts = Number(targetCust?.points) || 0
          const refundedUsed = Number(o.pointsUsed) || 0
          const earnedToReverse = Number(o.pointsEarned) || 0
          const updatedPoints = Math.max(0, currentPts + refundedUsed - earnedToReverse)
          const netPointsDelta = currentPts + refundedUsed - updatedPoints
          orderPatch.actualPointsDeducted = Math.max(0, netPointsDelta)
          customers = customers.map((c) => (c.id === o.customerId ? { ...c, points: updatedPoints } : c))
          if (isSupabaseConfigured && supabase) {
            safeSb(supabase.from('customers').update({ points: updatedPoints }).eq('id', o.customerId))
          }
        }
        // استرجاع مخزون المنتجات والمواد الخام عند الإلغاء
        const itemQtyMap = new Map()
        for (const item of o.items || []) {
          itemQtyMap.set(item.id, (itemQtyMap.get(item.id) || 0) + (Number(item.qty) || 0))
        }
        products = d.products.map((p) => {
          const restored = itemQtyMap.get(p.id) || 0
          if (!restored) return p
          const nextStock = (Number(p.stock) || 0) + restored
          if (isSupabaseConfigured && supabase) {
            safeSb(supabase.from('products').update({ stock: nextStock }).eq('id', p.id))
          }
          return { ...p, stock: nextStock }
        })
        const ingRestoreMap = new Map()
        for (const item of o.items || []) {
          const prod = d.products.find((p) => p.id === item.id)
          for (const part of prod?.recipe || []) {
            ingRestoreMap.set(part.ingredientId, (ingRestoreMap.get(part.ingredientId) || 0) + (Number(part.amount) || 0) * (Number(item.qty) || 0))
          }
        }
        ingredients = d.ingredients.map((ing) => {
          const restored = ingRestoreMap.get(ing.id) || 0
          if (!restored) return ing
          const nextStock = Math.round(((Number(ing.stock) || 0) + restored) * 100) / 100
          if (isSupabaseConfigured && supabase) {
            safeSb(supabase.from('ingredients').update({ stock: nextStock }).eq('id', ing.id))
          }
          return { ...ing, stock: nextStock }
        })
      }

      if (o.status === 'ملغي' && status !== 'ملغي') {
        if (o.customerId) {
          const targetCust = d.customers.find((c) => c.id === o.customerId)
          const currentPts = Number(targetCust?.points) || 0
          const usedToReapply = Number(o.pointsUsed) || 0
          const earnedToRestore = o.actualPointsDeducted !== undefined ? Number(o.actualPointsDeducted) : (Number(o.pointsEarned) || 0)
          const updatedPoints = Math.max(0, currentPts - usedToReapply + earnedToRestore)
          orderPatch.actualPointsDeducted = undefined
          customers = customers.map((c) => (c.id === o.customerId ? { ...c, points: updatedPoints } : c))
          if (isSupabaseConfigured && supabase) {
            safeSb(supabase.from('customers').update({ points: updatedPoints }).eq('id', o.customerId))
          }
        }
        const itemQtyMap = new Map()
        for (const item of o.items || []) {
          itemQtyMap.set(item.id, (itemQtyMap.get(item.id) || 0) + (Number(item.qty) || 0))
        }
        products = d.products.map((p) => {
          const deducted = itemQtyMap.get(p.id) || 0
          if (!deducted) return p
          const nextStock = Math.max(0, (Number(p.stock) || 0) - deducted)
          if (isSupabaseConfigured && supabase) {
            safeSb(supabase.from('products').update({ stock: nextStock }).eq('id', p.id))
          }
          return { ...p, stock: nextStock }
        })
        ingredients = deductOrderIngredients(d.ingredients || [], o.items || [], d.products)
        if (isSupabaseConfigured && supabase) {
          ingredients.forEach((ing, idx) => {
            if (ing.stock !== d.ingredients[idx]?.stock) {
              safeSb(supabase.from('ingredients').update({ stock: ing.stock }).eq('id', ing.id))
            }
          })
        }
      }

      return {
        orders: d.orders.map((x) => (x.id === id ? { ...x, ...orderPatch } : x)),
        customers,
        products,
        ingredients,
      }
    })

    setTimeout(() => {
      if (pendingStatusUpdatesRef.current[id] === pending) delete pendingStatusUpdatesRef.current[id]
    }, 4000)
    return true
  }

  return {
    applyCoupon,
    placeOrder,
    produceProductBatch,
    consumeIngredientsDirectly,
    whatsappLink,
    setOrderStatus,
  }
}
