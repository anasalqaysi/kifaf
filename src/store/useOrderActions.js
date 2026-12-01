import { supabase, isSupabaseConfigured } from '../supabase.js'
import { calculateOrderTotal, formatAmount } from '../utils/pricing.js'
import { isValidSaudiPhone } from '../utils/phoneUtils.js'
import {
  calculateRecipeConsumption,
  deductRecipeFromIngredients,
  deductOrderIngredients,
} from '../utils/inventory.js'
import { persistOrder, requireQuery } from '../utils/orderPersistence.js'
import { evaluateDeliveryForLocation } from '../utils/deliveryZones.js'
import { computeStatusTransition } from '../utils/orderStatusTransition.js'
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
      if (line.p.active === false || !Number.isInteger(line.qty) || line.qty <= 0 || line.qty > availability.maxServings) {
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
    // إعادة حساب رسوم التوصيل من الموقع ونطاقات المتجر بدل الاعتماد على القيمة القادمة من الواجهة
    let verifiedDeliveryFee = customDeliveryFee
    let verifiedDeliveryZone = deliveryZone
    if (type === 'delivery') {
      const delivery = evaluateDeliveryForLocation(deliveryLocation, db.deliveryZones, db.deliverySettings)
      if (!delivery.isCovered || typeof delivery.fee !== 'number' || Number.isNaN(delivery.fee)) {
        throw new Error('موقع التوصيل غير محدد أو خارج نطاقات التوصيل المدعومة')
      }
      verifiedDeliveryFee = delivery.fee
      verifiedDeliveryZone = delivery.zone || null
    }
    const hasVerifiedPhone = isValidSaudiPhone(user?.phone || '')
    const { pointsDiscount, pointsUsed, deliveryFee, total } = calculateOrderTotal({
      subtotal: cartSubtotal,
      type,
      deliveryFee: verifiedDeliveryFee,
      couponDiscount: effectiveCouponDiscount,
      points: hasVerifiedPhone ? (user?.points || 0) : 0,
      usePoints: hasVerifiedPhone && usePoints,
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
      deliveryZone: verifiedDeliveryZone,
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
      pointsEarned: hasVerifiedPhone ? Math.floor(total * s.pointsPerRiyal) : 0,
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
            order,
            customer: user,
          })
        } catch (error) {
          console.error('Order save failed:', error)
          const msg = String(error?.message || '')
          if (msg.includes('INSUFFICIENT_PRODUCT_STOCK') || msg.includes('INSUFFICIENT_INGREDIENT_STOCK')) {
            throw new Error('المخزون لا يكفي لأحد أصناف سلتك حالياً، حدّث الصفحة وعدّل الكمية')
          }
          if (msg.includes('INVALID_COUPON') || msg.includes('COUPON_MIN_ORDER_NOT_MET')) {
            throw new Error('الكوبون المستخدم غير صالح أو لم يبلغ الحد الأدنى للطلب')
          }
          throw new Error('تعذر تأكيد حفظ الطلب. سلتك محفوظة، تحقق من اتصالك وحاول مجدداً')
        }
        order.no = saved.order_number
        order.createdAt = new Date(saved.created_at).getTime()
        if (saved.subtotal !== undefined) order.subtotal = Number(saved.subtotal)
        if (saved.discount !== undefined) order.discount = Number(saved.discount)
        if (saved.points_discount !== undefined) order.pointsDiscount = Number(saved.points_discount)
        if (saved.points_used !== undefined) order.pointsUsed = Number(saved.points_used)
        if (saved.delivery_fee !== undefined) order.deliveryFee = Number(saved.delivery_fee)
        if (saved.total !== undefined) order.total = Number(saved.total)
        if (saved.points_earned !== undefined) order.pointsEarned = Number(saved.points_earned)
        order.hasSyncWarning = Boolean(saved.hasSyncWarning)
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
        customers: d.customers.map((c) => (c.id === user.id ? { ...c, points: Math.max(0, user.points - order.pointsUsed + order.pointsEarned) } : c)),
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
        // التحقق من أن الحالة لم تتغير من جهاز آخر قبل الكتابة (منع التكرار والتعارض)
        await requireQuery(
          supabase.from('orders').update({ status }).eq('id', id).eq('status', original.status).select('id').single()
        )
      } catch (error) {
        console.error('Order status save failed:', error)
        delete pendingStatusUpdatesRef.current[id]
        notify('تعذر حفظ حالة الطلب (ربما تغيّرت من جهاز آخر)، حدّث الصفحة وحاول مجدداً')
        return false
      }
    }
    // قفل الحالة مؤقتاً في الذاكرة المحلية لمنع التراجع عنها أثناء المزامنة
    const pending = { status, timestamp: Date.now(), saving: false }
    pendingStatusUpdatesRef.current[id] = pending

    // حساب آثار النقاط والمخزون مرة واحدة فقط خارج مُحدِّث الحالة
    const transition = computeStatusTransition(original, status, {
      customers: db.customers,
      products: db.products,
      ingredients: db.ingredients || [],
    })
    const productStock = new Map(transition.productUpdates.map((u) => [u.id, u.stock]))
    const ingredientStock = new Map(transition.ingredientUpdates.map((u) => [u.id, u.stock]))
    const custUpdate = transition.customerUpdate

    patch((d) => ({
      orders: d.orders.map((x) => (x.id === id ? { ...x, ...transition.orderPatch } : x)),
      customers: custUpdate
        ? d.customers.map((c) => (c.id === custUpdate.id ? { ...c, points: custUpdate.points } : c))
        : d.customers,
      products: productStock.size
        ? d.products.map((p) => (productStock.has(p.id) ? { ...p, stock: productStock.get(p.id) } : p))
        : d.products,
      ingredients: ingredientStock.size
        ? d.ingredients.map((ing) => (ingredientStock.has(ing.id) ? { ...ing, stock: ingredientStock.get(ing.id) } : ing))
        : d.ingredients,
    }))

    if (isSupabaseConfigured && supabase) {
      if (custUpdate) safeSb(supabase.from('customers').update({ points: custUpdate.points }).eq('id', custUpdate.id))
      transition.productUpdates.forEach((u) => safeSb(supabase.from('products').update({ stock: u.stock }).eq('id', u.id)))
      transition.ingredientUpdates.forEach((u) => safeSb(supabase.from('ingredients').update({ stock: u.stock }).eq('id', u.id)))
    }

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
