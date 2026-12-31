import { supabase, isSupabaseConfigured } from '../supabase.js'
import { calculateOrderTotal, formatAmount } from '../utils/pricing.js'
import { isValidSaudiPhone } from '../utils/phoneUtils.js'
import { convertUnit, normalizeRecipe, roundQty } from '../utils/costing.js'
import {
  resolveProductRecipe,
  getAddonRecipeItems,
  getEffectiveProductPrice,
} from '../utils/productHelpers.js'
import {
  deductRecipeFromIngredients,
  deductOrderStock,
  getMaxPrepBatches,
} from '../utils/inventory.js'
import { persistOrder, requireQuery } from '../utils/orderPersistence.js'
import { evaluateDeliveryForLocation } from '../utils/deliveryZones.js'
import { computeStatusTransition } from '../utils/orderStatusTransition.js'
import {
  getOrderMaxLeadHours,
  validatePreorderTime,
  formatPreorderTime,
} from '../utils/preorder.js'
import { uid, STATUSES, logError } from './helpers.js'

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
    const clean = String(code || '').trim().toLowerCase()
    const c = db.coupons.find((x) => x.code.toLowerCase() === clean && x.active)
    if (!c) return { error: 'الكوبون غير صالح' }
    if (c.expiresAt && new Date(c.expiresAt).getTime() <= Date.now()) {
      return { error: 'انتهت صلاحية هذا الكوبون' }
    }
    if (c.maxUses != null && Number(c.uses || 0) >= Number(c.maxUses)) {
      return { error: 'تم استنفاد الحد الأقصى لاستخدام هذا الكوبون' }
    }
    if (subtotal < c.minOrder) return { error: `الحد الأدنى للطلب ${formatAmount(c.minOrder)} ريال` }
    const discount = c.type === 'percent' ? (subtotal * Math.min(100, Math.max(0, c.value))) / 100 : c.value
    return { coupon: c, discount: Math.min(discount, subtotal) }
  }

  const validateCoupon = async (code, subtotal) => {
    const clean = String(code || '').trim()
    if (!clean) return { error: 'يرجى إدخال رمز الكوبون' }
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase.rpc('validate_coupon', {
          p_code: clean,
          p_subtotal: Math.max(0, Number(subtotal) || 0),
        })
        if (error) {
          logError('validate_coupon error:', error)
          return { error: 'تعذر التحقق من الكوبون حالياً، حاول مجدداً' }
        }
        if (!data?.valid) {
          return { error: data?.error || 'الكوبون غير صالح' }
        }
        return {
          coupon: {
            code: data.code,
            type: data.type,
            value: Number(data.value) || 0,
            minOrder: Number(data.min_order) || 0,
          },
          discount: Number(data.discount) || 0,
        }
      } catch (err) {
        logError('validate_coupon exception:', err)
        return { error: 'تعذر التحقق من الكوبون حالياً، حاول مجدداً' }
      }
    }
    return applyCoupon(clean, subtotal)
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
    paymentMethod = 'whatsapp_pay',
    deliveryFee: customDeliveryFee,
    deliveryLocation = null,
    deliveryZone = null,
    address = '',
    scheduledFor = null,
  }) => {
    if (placingOrderRef.current) throw new Error('جاري حفظ طلبك، يرجى الانتظار')
    if (!user) throw new Error('سجّل دخولك قبل تأكيد الطلب')
    if (!cartLines.length) throw new Error('سلتك فارغة، أضف منتجات قبل تأكيد الطلب')
    for (const line of cartLines) {
      const availability = getProductAvailability(line.p, line.selectedAddons || [])
      if (line.p.active === false || !Number.isInteger(line.qty) || line.qty <= 0 || line.qty > availability.maxServings) {
        throw new Error(`الكمية المطلوبة من ${line.p.name} غير متوفرة، عدّل السلة وحاول مجدداً`)
      }
    }
    if (!isSupabaseConfigured || (db.ingredients || []).length > 0 || (db.preparations || []).length > 0) {
      const ingredientUse = new Map()
      const prepUse = new Map()
      for (const line of cartLines) {
        const recipeParts = normalizeRecipe(resolveProductRecipe(line.p, db.recipes || []))
        const addonParts = normalizeRecipe(getAddonRecipeItems(line.selectedAddons || []))
        for (const part of [...recipeParts, ...addonParts]) {
          if (part.amount <= 0) continue
          if (part.type === 'prep') {
            const prep = (db.preparations || []).find((item) => item.id === part.id)
            const unit = prep?.yieldUnit || 'جرام'
            const need = convertUnit(part.amount, part.unit || unit, unit) * line.qty
            if (need > 0) prepUse.set(part.id, (prepUse.get(part.id) || 0) + need)
          } else {
            const ing = (db.ingredients || []).find((item) => item.id === part.id)
            const unit = ing?.unit || 'جرام'
            const need = convertUnit(part.amount, part.unit || unit, unit) * line.qty
            if (need > 0) ingredientUse.set(part.id, (ingredientUse.get(part.id) || 0) + need)
          }
        }
      }
      for (const [id, needed] of ingredientUse) {
        const ingredient = (db.ingredients || []).find((item) => item.id === id)
        if (!ingredient || Number(ingredient.stock) < needed) {
          throw new Error('المخزون لا يكفي لجميع أصناف السلة، عدّل الكميات وحاول مجدداً')
        }
      }
      for (const [id, needed] of prepUse) {
        const prep = (db.preparations || []).find((item) => item.id === id)
        if (!prep || Number(prep.stock) < needed) {
          throw new Error('مخزون الخلطات نصف المصنّعة لا يكفي لجميع أصناف السلة، عدّل الكميات وحاول مجدداً')
        }
      }
    }
    const s = db.settings
    const validatedCouponRes = coupon?.code
      ? (isSupabaseConfigured && !isAdmin
        ? await validateCoupon(coupon.code, cartSubtotal)
        : applyCoupon(coupon.code, cartSubtotal))
      : null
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
    const maxLeadHours = getOrderMaxLeadHours(cartLines)
    let verifiedScheduledFor = null
    if (maxLeadHours > 0) {
      const check = validatePreorderTime(scheduledFor, maxLeadHours)
      if (!check.valid) throw new Error(check.error)
      verifiedScheduledFor = check.iso
    }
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
    const orderItems = cartLines.map((l) => ({
      id: l.p.id,
      name: l.p.name,
      price: l.unitPrice,
      basePrice: getEffectiveProductPrice(l.p).finalPrice,
      qty: l.qty,
      img: l.p.img,
      addons: (l.selectedAddons || []).map((a) => ({
        id: a.id,
        name: a.name,
        price: a.price,
        linkType: a.linkType,
        linkId: a.linkId,
        linkAmount: a.linkAmount,
        linkUnit: a.linkUnit,
      })),
    }))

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
      pointsCredited: false,
      paymentMethod,
      paymentStatus: 'unpaid',
      scheduledFor: verifiedScheduledFor,
      createdAt: Date.now(),
    }

    // خصم المواد الخام ونصف المصنّعة (للمنتجات ذات الوصفة) أو المخزون الجاهز (للمنتجات بدون وصفة)
    const deducted = deductOrderStock({
      ingredients: db.ingredients || [],
      preparations: db.preparations || [],
      recipes: db.recipes || [],
      orderItems,
      products: db.products,
    })
    const changedIngredients = deducted.ingredients.filter((ing, index) => ing.stock !== (db.ingredients || [])[index]?.stock)
    const changedPreparations = deducted.preparations.filter((prep, index) => prep.stock !== (db.preparations || [])[index]?.stock)
    const changedProducts = deducted.products.filter((prod, index) => prod.stock !== db.products[index]?.stock)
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
          logError('Order save failed:', error)
          const msg = String(error?.message || '')
          if (
            msg.includes('INSUFFICIENT_PRODUCT_STOCK') ||
            msg.includes('INSUFFICIENT_INGREDIENT_STOCK') ||
            msg.includes('INSUFFICIENT_PREPARATION_STOCK')
          ) {
            throw new Error('المخزون لا يكفي لأحد أصناف سلتك حالياً، حدّث الصفحة وعدّل الكمية')
          }
          if (msg.includes('PAYMENT_METHOD_NOT_ALLOWED')) {
            throw new Error('طريقة الدفع المختارة غير متاحة حالياً، يرجى اختيار الدفع عند الاستلام أو عبر واتساب')
          }
          if (msg.includes('ORDER_QTY_LIMIT_EXCEEDED') || msg.includes('ORDER_TOO_MANY_ITEMS')) {
            throw new Error('تجاوزت الحد الأقصى للكمية المسموح بها في الطلب الواحد')
          }
          if (msg.includes('TOO_MANY_PENDING_ORDERS')) {
            throw new Error('لديك عدة طلبات قيد الانتظار بالفعل، انتظر معالجتها قبل إرسال طلب جديد')
          }
          if (msg.includes('ORDER_RATE_LIMITED')) {
            throw new Error('يرجى الانتظار بضع ثوانٍ قبل إرسال طلب جديد')
          }
          if (msg.includes('ORDER_NOTES_TOO_LONG')) {
            throw new Error('ملاحظات الطلب طويلة جداً، يرجى اختصارها')
          }
          if (msg.includes('REQUIRED_ADDON_MISSING')) {
            throw new Error('يرجى اختيار الخيارات الإجبارية للمنتج قبل تأكيد الطلب')
          }
          if (msg.includes('SINGLE_SELECT_ADDON_VIOLATION')) {
            throw new Error('يرجى اختيار خيار واحد فقط من الخيارات الإجبارية')
          }
          if (msg.includes('COUPON_EXPIRED')) {
            throw new Error('انتهت صلاحية الكوبون المستخدم')
          }
          if (msg.includes('COUPON_LIMIT_REACHED')) {
            throw new Error('تم استنفاد الحد الأقصى لاستخدام الكوبون')
          }
          if (msg.includes('COUPON_ALREADY_USED')) {
            throw new Error('لقد استخدمت هذا الكوبون من قبل')
          }
          if (msg.includes('INVALID_COUPON') || msg.includes('COUPON_MIN_ORDER_NOT_MET')) {
            throw new Error('الكوبون المستخدم غير صالح أو لم يبلغ الحد الأدنى للطلب')
          }
          if (msg.includes('DELIVERY_LOCATION_REQUIRED')) {
            throw new Error('يرجى تحديد موقع التوصيل على الخريطة أولاً')
          }
          if (msg.includes('DELIVERY_OUTSIDE_SUPPORTED_ZONES')) {
            throw new Error('نعتذر، موقع التوصيل المحدد خارج نطاقات التوصيل المدعومة حالياً')
          }
          if (msg.includes('PREORDER_TIME_REQUIRED')) {
            throw new Error('يرجى تحديد موعد الاستلام أو التوصيل للأصناف ذات الطلب المسبق')
          }
          if (msg.includes('PREORDER_TIME_TOO_SOON')) {
            throw new Error('الموعد المختار أقرب من الحد الأدنى المطلوب للطلب المسبق، يرجى اختيار وقت أبعد')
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
        if (saved.delivery_lat != null && saved.delivery_lng != null) {
          order.deliveryLocation = { lat: Number(saved.delivery_lat), lng: Number(saved.delivery_lng) }
          order.mapLink = `https://maps.google.com/?q=${Number(saved.delivery_lat)},${Number(saved.delivery_lng)}`
        }
        if (saved.delivery_zone_name !== undefined) {
          order.deliveryZone = saved.delivery_zone_name ? { name: saved.delivery_zone_name } : null
        }
        if (saved.total !== undefined) order.total = Number(saved.total)
        if (saved.points_earned !== undefined) order.pointsEarned = Number(saved.points_earned)
        if (saved.points_credited !== undefined) order.pointsCredited = Boolean(saved.points_credited)
        if (saved.payment_method !== undefined) order.paymentMethod = saved.payment_method
        if (saved.payment_status !== undefined) order.paymentStatus = saved.payment_status
        if (saved.scheduled_for !== undefined) order.scheduledFor = saved.scheduled_for || null
        order.hasSyncWarning = Boolean(saved.hasSyncWarning)
      }

      patch((d) => ({
        orders: [order, ...d.orders.filter((o) => o.id !== order.id)],
        ingredients: (d.ingredients || []).map((ing) => {
          const changed = changedIngredients.find((item) => item.id === ing.id)
          return changed ? { ...ing, stock: changed.stock } : ing
        }),
        preparations: (d.preparations || []).map((prep) => {
          const changed = changedPreparations.find((item) => item.id === prep.id)
          return changed ? { ...prep, stock: changed.stock } : prep
        }),
        products: d.products.map((p) => {
          const changed = changedProducts.find((item) => item.id === p.id)
          return changed ? { ...p, stock: changed.stock } : p
        }),
        coupons: d.coupons.map((c) => (effectiveCoupon && c.id === effectiveCoupon.id ? { ...c, uses: c.uses + 1 } : c)),
        customers: d.customers.map((c) => (c.id === user.id ? { ...c, points: Math.max(0, user.points - order.pointsUsed) } : c)),
      }))
      setCart([])
      return order
    } finally {
      placingOrderRef.current = false
    }
  }

  // ---------- Semi-Finished Preparation Batch Production ----------
  const producePreparationBatch = (prepId, batches = 1) => {
    if (!isAdmin) return { error: 'غير مصرح بهذه العملية' }
    const count = Math.max(1, Number(batches) || 1)
    const prep = (db.preparations || []).find((x) => x.id === prepId)
    if (!prep) return { error: 'الصنف نصف المصنّع غير موجود' }

    const items = normalizeRecipe(prep.items || [])
    if (items.length === 0) {
      const msg = 'هذا الصنف نصف المصنّع لا يحتوي على مكونات خام بعد'
      notify(msg)
      return { error: msg }
    }

    const { maxServings, limitingIngredient } = getMaxPrepBatches(prep, db.ingredients || [])
    if (maxServings < count) {
      const msg = limitingIngredient
        ? `المخزون غير كافٍ: يحتاج ${limitingIngredient.name} (المتوفر: ${limitingIngredient.stock} ${limitingIngredient.unit})`
        : 'المخزون غير كافٍ لتحضير هذه الدفعة'
      notify(msg)
      return { error: msg }
    }

    const newIngs = deductRecipeFromIngredients(db.ingredients || [], items, count)
    const addedAmount = roundQty((Number(prep.yieldAmount) || 0) * count)
    const nextPrepStock = roundQty((Number(prep.stock) || 0) + addedAmount)
    const newPreps = (db.preparations || []).map((x) => (x.id === prepId ? { ...x, stock: nextPrepStock } : x))

    patch(() => ({ ingredients: newIngs, preparations: newPreps }))

    if (isSupabaseConfigured && supabase) {
      Promise.resolve(
        supabase.rpc('admin_produce_preparation', { p_prep_id: prepId, p_batches: count })
      ).then(({ error }) => {
        if (error) {
          logError('admin_produce_preparation failed:', error)
          notify('تعذر حفظ إنتاج الدفعة على الخادم، حدّث الصفحة للتحقق من المخزون')
        }
      })
    }

    notify(`تم تحضير ${count} دفعة من ${prep.name} (+${addedAmount} ${prep.yieldUnit}) وخصم المواد الخام بنجاح`)
    return { success: true }
  }

  const whatsappLink = (o) => {
    const typeLbl = { pickup: 'استلام من المقهى', delivery: 'توصيل' }[o.type] || 'استلام من المقهى'
    const lines = [
      `*طلب جديد #${o.no} — ${db.settings.name}*`,
      '',
      ...o.items.map((i) => {
        const addonText = i.addons?.length ? ` (${i.addons.map((a) => a.name).join('، ')})` : ''
        return `• ${i.name}${addonText} × ${i.qty} = ${formatAmount(i.price * i.qty)} ريال`
      }),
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
      o.scheduledFor ? `موعد التسليم (طلب مسبق): ${formatPreorderTime(o.scheduledFor)}` : null,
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
    // Keep the displayed state unchanged until the server confirms the atomic transition.
    pendingStatusUpdatesRef.current[id] = { status: original.status, timestamp: Date.now(), saving: true }
    let serverPointsCredited = original.pointsCredited
    if (isSupabaseConfigured) {
      try {
        const res = await requireQuery(
          supabase.rpc('admin_set_order_status', {
            p_order_id: id,
            p_next_status: status,
            p_expected_status: original.status,
          })
        )
        if (res && typeof res.points_credited === 'boolean') {
          serverPointsCredited = res.points_credited
        }
      } catch (error) {
        logError('Order status save failed:', error)
        delete pendingStatusUpdatesRef.current[id]
        notify('تعذر حفظ حالة الطلب (ربما تغيّرت من جهاز آخر أو لا يكفي المخزون)، حدّث الصفحة وحاول مجدداً')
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
      preparations: db.preparations || [],
      recipes: db.recipes || [],
    })
    const productStock = new Map(transition.productUpdates.map((u) => [u.id, u.stock]))
    const ingredientStock = new Map(transition.ingredientUpdates.map((u) => [u.id, u.stock]))
    const prepStock = new Map(transition.preparationUpdates.map((u) => [u.id, u.stock]))
    const custUpdate = transition.customerUpdate
    const nextOrderPatch = isSupabaseConfigured
      ? { ...transition.orderPatch, pointsCredited: serverPointsCredited }
      : transition.orderPatch

    patch((d) => ({
      orders: d.orders.map((x) => (x.id === id ? { ...x, ...nextOrderPatch } : x)),
      customers: custUpdate
        ? d.customers.map((c) => (c.id === custUpdate.id ? { ...c, points: custUpdate.points } : c))
        : d.customers,
      products: productStock.size
        ? d.products.map((p) => (productStock.has(p.id) ? { ...p, stock: productStock.get(p.id) } : p))
        : d.products,
      ingredients: ingredientStock.size
        ? d.ingredients.map((ing) => (ingredientStock.has(ing.id) ? { ...ing, stock: ingredientStock.get(ing.id) } : ing))
        : d.ingredients,
      preparations: prepStock.size
        ? (d.preparations || []).map((prep) => (prepStock.has(prep.id) ? { ...prep, stock: prepStock.get(prep.id) } : prep))
        : d.preparations,
    }))

    setTimeout(() => {
      if (pendingStatusUpdatesRef.current[id] === pending) delete pendingStatusUpdatesRef.current[id]
    }, 4000)
    return true
  }

  const cancelMyOrder = async (id) => {
    const original = db.orders.find((o) => o.id === id)
    if (!user) {
      notify('يرجى تسجيل الدخول لإلغاء الطلب')
      return false
    }
    if (!original) return false
    if (original.status !== 'جديد') {
      notify('بدأ الباريستا بتحضير طلبك بالفعل، لا يمكن إلغاؤه الآن')
      return false
    }
    if (pendingStatusUpdatesRef.current[id]?.saving) {
      notify('جاري تحديث حالة الطلب، يرجى الانتظار')
      return false
    }

    pendingStatusUpdatesRef.current[id] = { status: original.status, timestamp: Date.now(), saving: true }

    if (isSupabaseConfigured && supabase) {
      try {
        await requireQuery(supabase.rpc('cancel_my_order', { p_order_id: id }))
      } catch (error) {
        logError('Customer order cancel failed:', error)
        delete pendingStatusUpdatesRef.current[id]
        const msg = String(error?.message || '')
        if (msg.includes('ORDER_ALREADY_PREPARING')) {
          notify('بدأ الباريستا بتحضير طلبك بالفعل، لا يمكن إلغاؤه الآن')
        } else if (msg.includes('ORDER_FORBIDDEN')) {
          notify('لا يمكنك إلغاء هذا الطلب')
        } else if (msg.includes('AUTH_REQUIRED')) {
          notify('يرجى تسجيل الدخول لإلغاء الطلب')
        } else {
          notify('تعذر إلغاء الطلب حالياً، تحقق من اتصالك وحاول مجدداً')
        }
        return false
      }

      const pending = { status: 'ملغي', timestamp: Date.now(), saving: false }
      pendingStatusUpdatesRef.current[id] = pending
      const refundedUsed = Number(original.pointsUsed) || 0
      const earnedToReverse = original.pointsCredited === true ? (Number(original.pointsEarned) || 0) : 0

      patch((d) => ({
        orders: d.orders.map((x) => (x.id === id ? { ...x, status: 'ملغي', pointsCredited: false } : x)),
        customers: original.customerId
          ? d.customers.map((c) => (
              c.id === original.customerId
                ? { ...c, points: Math.max(0, (Number(c.points) || 0) + refundedUsed - earnedToReverse) }
                : c
            ))
          : d.customers,
      }))

      setTimeout(() => {
        if (pendingStatusUpdatesRef.current[id] === pending) delete pendingStatusUpdatesRef.current[id]
      }, 4000)

      notify(`تم إلغاء الطلب #${original.no} بنجاح`)
      return true
    }

    // الوضع المحلي (بدون Supabase)
    const transition = computeStatusTransition(original, 'ملغي', {
      customers: db.customers,
      products: db.products,
      ingredients: db.ingredients || [],
      preparations: db.preparations || [],
      recipes: db.recipes || [],
    })
    const productStock = new Map(transition.productUpdates.map((u) => [u.id, u.stock]))
    const ingredientStock = new Map(transition.ingredientUpdates.map((u) => [u.id, u.stock]))
    const prepStock = new Map(transition.preparationUpdates.map((u) => [u.id, u.stock]))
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
      preparations: prepStock.size
        ? (d.preparations || []).map((prep) => (prepStock.has(prep.id) ? { ...prep, stock: prepStock.get(prep.id) } : prep))
        : d.preparations,
    }))
    delete pendingStatusUpdatesRef.current[id]
    notify(`تم إلغاء الطلب #${original.no} بنجاح`)
    return true
  }

  return {
    applyCoupon,
    validateCoupon,
    placeOrder,
    producePreparationBatch,
    whatsappLink,
    setOrderStatus,
    cancelMyOrder,
  }
}
