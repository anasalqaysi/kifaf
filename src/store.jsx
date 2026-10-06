import { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react'
import { calculateOrderTotal, formatAmount } from './pricing.js'
import {
  calculateRecipeConsumption,
  getMaxServings,
  deductRecipeFromIngredients,
  deductOrderIngredients,
} from './inventory.js'

import { playOrderChime, unlockAudio } from './audio.js'
export { playOrderChime, unlockAudio }

/**
 * طبقة البيانات: تدعم إدارة المنتجات والمواد الخام ووصفات التحضير ونسب الاستهلاك
 */

const KEY = 'kifaf.db.v5'
const uid = () => Math.random().toString(36).slice(2, 10)

const seed = () => ({
  settings: {
    name: 'كفاف',
    whatsapp: '966500000000',
    pointsPerRiyal: 1,
    redeemPoints: 100,
    redeemValue: 10,
    address: 'الرياض',
    hours: 'يومياً من 7 صباحاً حتى 1 بعد منتصف الليل',
  },
  categories: [
    { id: 'iced', name: 'المشروبات' },
  ],
  // المواد الخام في المخزون (سكر، طحين، خميرة، حليب، قهوة...)
  ingredients: [
    { id: 'ing_sugar', name: 'سكر أبيض ناعم', unit: 'جرام', stock: 5000, minStock: 500, costPerUnit: 0.005 },
    { id: 'ing_flour', name: 'طحين فاخر كويتي', unit: 'جرام', stock: 8000, minStock: 1000, costPerUnit: 0.004 },
    { id: 'ing_yeast', name: 'خميرة فورية', unit: 'جرام', stock: 400, minStock: 80, costPerUnit: 0.04 },
    { id: 'ing_butter', name: 'زبدة طبيعية غير مملحة', unit: 'جرام', stock: 3500, minStock: 500, costPerUnit: 0.035 },
    { id: 'ing_egg', name: 'بيض طازج', unit: 'حبة', stock: 60, minStock: 12, costPerUnit: 0.75 },
    { id: 'ing_chocolate', name: 'شوكولاتة بلجيكية داكنة', unit: 'جرام', stock: 2500, minStock: 400, costPerUnit: 0.06 },
    { id: 'ing_matcha', name: 'بودرة ماتشا يابانية (Uji)', unit: 'جرام', stock: 600, minStock: 100, costPerUnit: 0.4 },
    { id: 'ing_milk', name: 'حليب كامل الدسم طازج', unit: 'مل', stock: 12000, minStock: 2500, costPerUnit: 0.006 },
    { id: 'ing_coffee', name: 'حبوب بن إثيوبي مختص', unit: 'جرام', stock: 3000, minStock: 600, costPerUnit: 0.12 },
  ],
  // قائمة المنتجات الأصلية فقط مع وصفاتها
  products: [
    {
      id: 'p1',
      name: 'آيس ماتشا لاتيه',
      desc: 'ماتشا يابانية فاخرة باردة مع حليب منعش.',
      price: 24,
      cat: 'iced',
      img: '/img/matcha.jpg',
      stock: 50,
      minStock: 10,
      active: true,
      recipe: [
        { ingredientId: 'ing_matcha', amount: 12 },
        { ingredientId: 'ing_milk', amount: 220 },
        { ingredientId: 'ing_sugar', amount: 10 },
      ],
    },
    {
      id: 'p2',
      name: 'قهوة مختصة V60 بارد',
      desc: 'تقطير يدوي لحبوب إثيوبية مختصة مع مكعبات الثلج.',
      price: 22,
      cat: 'iced',
      img: '/img/v60.jpg',
      stock: 50,
      minStock: 10,
      active: true,
      recipe: [
        { ingredientId: 'ing_coffee', amount: 20 },
      ],
    },
  ],
  customers: [
    { id: 'admin', name: 'مدير المقهى', phone: '0500000000', pass: 'admin123', points: 0, role: 'admin', createdAt: Date.now() },
    { id: 'c1', name: 'عميل تجريبي', phone: '0551111111', pass: '1234', points: 20, role: 'customer', createdAt: Date.now() },
  ],
  orders: [],
  reservations: [],
  coupons: [
    { id: 'k1', code: 'WELCOME10', type: 'percent', value: 10, minOrder: 30, active: true, uses: 0 },
    { id: 'k2', code: 'KAFAF5', type: 'fixed', value: 5, minOrder: 20, active: true, uses: 0 },
  ],
  offers: [
    { id: 'o1', title: 'اشترِ 2 واحصل على كرواسون مجاناً', desc: 'على أي مشروبين ساخنين من 7 إلى 11 صباحاً.', badge: 'عرض الصباح', active: true },
    { id: 'o2', title: 'نقاط مضاعفة يوم الخميس', desc: 'كل طلب يوم الخميس يمنحك ضعف النقاط.', badge: 'ولاء', active: true },
    { id: 'o3', title: 'خصم 10% لأول طلب', desc: 'استخدم الكود WELCOME10 عند إتمام الطلب.', badge: 'عميل جديد', active: true },
  ],
  session: null,
})

const load = () => {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      const s = seed()

      let orders = parsed.orders || []
      let customers = parsed.customers && parsed.customers.length > 0 ? parsed.customers : s.customers

      // إضافة النقاط فوراً لأي طلبات سابقة مكتملة الدفع ولم تكن أضيفت نقاطها
      orders = orders.map((o) => {
        if (!o.pointsCredited && o.customerId && o.status !== 'ملغي' && (o.pointsEarned || 0) > 0) {
          customers = customers.map((c) => (c.id === o.customerId ? { ...c, points: c.points + o.pointsEarned } : c))
          return { ...o, pointsCredited: true }
        }
        return o
      })

      return {
        ...s,
        ...parsed,
        orders,
        customers,
        ingredients: parsed.ingredients && parsed.ingredients.length > 0 ? parsed.ingredients : s.ingredients,
        products: parsed.products && parsed.products.length > 0 ? parsed.products : s.products,
        categories: parsed.categories && parsed.categories.length > 0 ? parsed.categories : s.categories,
      }
    }
  } catch { /* ignore */ }
  return seed()
}

const Ctx = createContext(null)
export const useStore = () => useContext(Ctx)

export function isValidSaudiPhone(phone) {
  if (!phone) return false
  const clean = String(phone).replace(/[\s\-+]/g, '')
  return /^05[0-9]{8}$/.test(clean) || /^9665[0-9]{8}$/.test(clean) || /^5[0-9]{8}$/.test(clean)
}

export function formatSaudiPhone(phone) {
  if (!phone) return ''
  let clean = String(phone).replace(/[\s\-+]/g, '')
  if (clean.startsWith('9665')) clean = '0' + clean.slice(3)
  if (clean.startsWith('5') && clean.length === 9) clean = '0' + clean
  return clean
}

export const STATUSES = ['جديد', 'قيد التحضير', 'جاهز للاستلام', 'خرج للتوصيل', 'مكتمل', 'ملغي']
export const RES_STATUSES = ['بانتظار التأكيد', 'مؤكد', 'ملغي']

export function StoreProvider({ children }) {
  const [db, setDb] = useState(load)
  const [cart, setCart] = useState([])
  const [cartOpen, setCartOpen] = useState(false)
  const [toast, setToast] = useState(null)

  // عزل جلسة تسجيل الدخول لكل نافذة/متصفح على حدة (حتى لا يخرج أحدهما الآخر)
  const [sessionId, setSessionId] = useState(() => {
    try {
      return sessionStorage.getItem('kifaf.session') || null
    } catch {
      return null
    }
  })

  const isSyncingRef = useRef(false)

  // 1. حفظ محلي وسيرفر مشترك عند أي تحديث لقاعدة البيانات
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(db))

    if (!isSyncingRef.current) {
      const payload = JSON.stringify({ ...db, updatedAt: Date.now() })
      fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      }).catch(() => {})
    }
  }, [db])

  // 2. مزامنة فورية في نفس المتصفح عبر storage event
  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue)
          setDb((prev) => ({
            ...prev,
            ...parsed,
          }))
        } catch {}
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  // 3. مزامنة حية وسريعة من السيرفر المشترك بين الأجهزة المختلفة والمتصفحات (Chrome, Edge, الجوال)
  useEffect(() => {
    const syncFromServer = async () => {
      try {
        const res = await fetch('/api/sync')
        if (!res.ok) return
        const serverData = await res.json()
        if (serverData && !serverData.empty && serverData.orders) {
          setDb((localDb) => {
            const serverOrders = serverData.orders || []
            const localOrders = localDb.orders || []

            const hasOrdersDelta =
              serverOrders.length !== localOrders.length ||
              serverOrders.some((so) => {
                const lo = localOrders.find((x) => x.id === so.id)
                return !lo || lo.status !== so.status
              })

            if (hasOrdersDelta || (serverData.updatedAt && serverData.updatedAt > (localDb.updatedAt || 0))) {
              isSyncingRef.current = true
              setTimeout(() => { isSyncingRef.current = false }, 250)

              return {
                ...localDb,
                ...serverData,
              }
            }
            return localDb
          })
        } else if (serverData && serverData.empty) {
          fetch('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...db, updatedAt: Date.now() }),
          }).catch(() => {})
        }
      } catch {}
    }

    syncFromServer()
    const timer = setInterval(syncFromServer, 1200)
    return () => clearInterval(timer)
  }, [])

  const notify = useCallback((msg) => {
    setToast({ msg, id: uid() })
    setTimeout(() => setToast(null), 2800)
  }, [])

  const patch = (fn) => setDb((d) => ({ ...d, ...fn(d) }))

  const user = db.customers.find((c) => c.id === sessionId) || null
  const isAdmin = user?.role === 'admin'

  // حساب توفر المنتج الحقيقي بناءً على مخزون المواد الخام
  const getProductAvailability = useCallback((p) => {
    if (!p) return { available: false, maxServings: 0, limitingIngredient: null }
    const recipe = p.recipe || []
    if (recipe.length === 0) {
      const stock = Number(p.stock) || 0
      return { available: stock > 0, maxServings: stock, limitingIngredient: null }
    }
    const { maxServings: recipeServings, limitingIngredient } = getMaxServings(recipe, db.ingredients || [])
    const productStock = p.stock !== undefined ? Number(p.stock) : Infinity
    const maxServings = Math.min(productStock, recipeServings)
    return {
      available: maxServings > 0,
      maxServings,
      limitingIngredient,
    }
  }, [db.ingredients])

  // ---------- Cart ----------
  const addToCart = (p) => {
    setCart((c) => {
      const ex = c.find((i) => i.id === p.id)
      const qty = (ex?.qty || 0) + 1
      const avail = getProductAvailability(p)

      if (qty > avail.maxServings) {
        if (avail.maxServings <= 0) {
          notify(`عذراً، نفدت المواد الخام المطلوبة لـ ${p.name}`)
        } else {
          notify(`الكمية المتاحة لا تكفي (المتوفر: ${avail.maxServings} قطعة)`)
        }
        return c
      }

      notify(`أُضيف: ${p.name}`)
      return ex ? c.map((i) => (i.id === p.id ? { ...i, qty } : i)) : [...c, { id: p.id, qty: 1 }]
    })
  }

  const setQty = (id, qty) => {
    setCart((c) => {
      if (qty <= 0) return c.filter((i) => i.id !== id)
      const p = db.products.find((x) => x.id === id)
      if (p) {
        const avail = getProductAvailability(p)
        if (qty > avail.maxServings) {
          notify(`الحد الأقصى المتاح حالياً هو ${avail.maxServings} قطعة`)
          return c.map((i) => (i.id === id ? { ...i, qty: avail.maxServings } : i))
        }
      }
      return c.map((i) => (i.id === id ? { ...i, qty } : i))
    })
  }

  const cartLines = cart.map((i) => ({ ...i, p: db.products.find((p) => p.id === i.id) })).filter((l) => l.p)
  const cartCount = cart.reduce((s, i) => s + i.qty, 0)
  const cartSubtotal = cartLines.reduce((s, l) => s + l.p.price * l.qty, 0)

  // ---------- Auth ----------
  const loginAttemptsRef = useRef({})

  const signup = ({ name, phone, pass }) => {
    const cleanPhone = formatSaudiPhone(phone)
    if (!isValidSaudiPhone(cleanPhone)) return 'يرجى إدخال رقم جوال سعودي صحيح يبدأ بـ 05 (10 أرقام)'
    if (db.customers.some((c) => c.phone === cleanPhone)) return 'رقم الجوال مسجّل مسبقاً، يمكنك تسجيل الدخول به'
    if (!name || !name.trim()) return 'يرجى إدخال الاسم'
    if (!pass || String(pass).length < 4) return 'كلمة المرور يجب ألا تقل عن 4 خانات'
    const c = { id: uid(), name: name.trim(), phone: cleanPhone, pass: String(pass), points: 20, role: 'customer', createdAt: Date.now(), needsPasswordChange: false }
    patch((d) => ({ customers: [...d.customers, c] }))
    setSessionId(c.id)
    try { sessionStorage.setItem('kifaf.session', c.id) } catch {}
    notify('مرحباً بك! حصلت على 20 نقطة ترحيبية')
    return null
  }

  const login = ({ phone, pass }) => {
    const cleanPhone = formatSaudiPhone(phone)
    const now = Date.now()
    const attempt = loginAttemptsRef.current[cleanPhone] || { count: 0, lockedUntil: 0 }

    if (attempt.lockedUntil > now) {
      const remainingSecs = Math.ceil((attempt.lockedUntil - now) / 1000)
      return `تم إيقاف محاولات الدخول لهذا الرقم مؤقتاً لحماية الحساب من التخمين. يرجى الانتظار ${remainingSecs} ثانية.`
    }

    const c = db.customers.find((x) => x.phone === cleanPhone && String(x.pass) === String(pass))
    if (!c) {
      const nextCount = attempt.count + 1
      if (nextCount >= 5) {
        loginAttemptsRef.current[cleanPhone] = { count: 0, lockedUntil: now + 60000 }
        return 'تم إيقاف محاولات الدخول مؤقتاً لمدة دقيقة بسبب تكرار كلمة المرور الخاطئة لحماية حسابك.'
      }
      loginAttemptsRef.current[cleanPhone] = { count: nextCount, lockedUntil: 0 }
      return `بيانات الدخول غير صحيحة، يرجى التأكد من الرقم وكلمة المرور (المحاولات المتبقية: ${5 - nextCount})`
    }

    delete loginAttemptsRef.current[cleanPhone]
    setSessionId(c.id)
    try { sessionStorage.setItem('kifaf.session', c.id) } catch {}
    return null
  }

  const logout = () => {
    setSessionId(null)
    try { sessionStorage.removeItem('kifaf.session') } catch {}
  }

  const updateCustomerPassword = ({ customerId, currentPass, newPass, isForced = false }) => {
    const cust = db.customers.find((c) => c.id === customerId)
    if (!cust) return 'المستخدم غير موجود'
    if (!isForced && (!currentPass || String(cust.pass) !== String(currentPass))) {
      return 'كلمة المرور الحالية غير صحيحة'
    }
    if (!newPass || String(newPass).length < 4) {
      return 'كلمة المرور الجديدة يجب ألا تقل عن 4 خانات'
    }
    if (!isForced && String(cust.pass) === String(newPass)) {
      return 'كلمة المرور الجديدة يجب أن تكون مختلفة عن الحالية'
    }
    patch((d) => ({
      customers: d.customers.map((c) =>
        c.id === customerId ? { ...c, pass: String(newPass), needsPasswordChange: false } : c
      ),
    }))
    notify('تم تحديث كلمة المرور وحفظها بحسابك بنجاح ✓')
    return null
  }

  const resetPassword = ({ phone, pass }) => {
    const cleanPhone = formatSaudiPhone(phone)
    const custIndex = db.customers.findIndex((x) => x.phone === cleanPhone)
    if (custIndex === -1) return 'رقم الجوال غير مسجل لدينا'
    if (!pass || String(pass).length < 4) return 'كلمة المرور يجب ألا تقل عن 4 خانات'
    patch((d) => ({
      customers: d.customers.map((c, i) => i === custIndex ? { ...c, pass: String(pass), needsPasswordChange: true } : c),
    }))
    notify('تم تغيير كلمة المرور بنجاح! يمكنك الآن تسجيل الدخول')
    return null
  }

  // ---------- Coupons ----------
  const applyCoupon = (code, subtotal) => {
    const c = db.coupons.find((x) => x.code.toLowerCase() === code.trim().toLowerCase() && x.active)
    if (!c) return { error: 'الكوبون غير صالح' }
    if (subtotal < c.minOrder) return { error: `الحد الأدنى للطلب ${formatAmount(c.minOrder)} ريال` }
    const discount = c.type === 'percent' ? (subtotal * c.value) / 100 : c.value
    return { coupon: c, discount: Math.min(discount, subtotal) }
  }

  // ---------- Orders ----------
  const placeOrder = ({ name, phone, type, note, coupon, couponDiscount, usePoints, table, paymentMethod = 'apple_pay' }) => {
    const s = db.settings
    const { pointsDiscount, pointsUsed, deliveryFee, total } = calculateOrderTotal({
      subtotal: cartSubtotal, type, couponDiscount, points: user?.points || 0, usePoints,
      redeemPoints: s.redeemPoints, redeemValue: s.redeemValue,
    })
    const no = 1000 + db.orders.length + 1
    const orderItems = cartLines.map((l) => ({ id: l.p.id, name: l.p.name, price: l.p.price, qty: l.qty, img: l.p.img }))

    const order = {
      id: uid(), no, customerId: user?.id || null, name, phone, type, note, table,
      items: orderItems,
      subtotal: cartSubtotal, discount: couponDiscount, pointsDiscount, pointsUsed, deliveryFee,
      coupon: coupon?.code || null, total, status: 'جديد', pointsEarned: Math.floor(total * s.pointsPerRiyal),
      pointsCredited: true,
      paymentMethod,
      createdAt: Date.now(),
    }

    patch((d) => {
      // خصم المواد الخام المستهلكة في الطلب بناءً على وصفة كل منتج
      const updatedIngredients = deductOrderIngredients(d.ingredients || [], orderItems, d.products)

      return {
        orders: [order, ...d.orders],
        ingredients: updatedIngredients,
        products: d.products.map((p) => {
          const l = cartLines.find((x) => x.id === p.id)
          return l ? { ...p, stock: Math.max(0, p.stock - l.qty) } : p
        }),
        coupons: d.coupons.map((c) => (coupon && c.id === coupon.id ? { ...c, uses: c.uses + 1 } : c)),
        customers: d.customers.map((c) => (c.id === user?.id ? { ...c, points: Math.max(0, c.points - pointsUsed + order.pointsEarned) } : c)),
      }
    })
    setCart([])
    return order
  }

  // ---------- Batch Production / Kitchen Baking ----------
  // تحضير دفعة كيك / حلا وإضافتها لمخزون المنتجات الجاهزة وخصم المواد الخام
  const produceProductBatch = (productId, qty) => {
    const quantity = Math.max(1, Number(qty) || 1)
    const p = db.products.find((x) => x.id === productId)
    if (!p) return { error: 'المنتج غير موجود' }

    const recipe = p.recipe || []
    if (recipe.length === 0) {
      patch((d) => ({
        products: d.products.map((x) => (x.id === productId ? { ...x, stock: (Number(x.stock) || 0) + quantity } : x)),
      }))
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

    patch((d) => {
      const newIngs = deductRecipeFromIngredients(d.ingredients, recipe, quantity)
      const newProds = d.products.map((x) => (x.id === productId ? { ...x, stock: (Number(x.stock) || 0) + quantity } : x))
      return { ingredients: newIngs, products: newProds }
    })

    notify(`تم تحضير ${quantity} قطعة من ${p.name} وخصم المواد الخام من المخزون بنجاح`)
    return { success: true }
  }

  // خصم مباشر للمكونات (مثلاً لاختبار الاستهلاك أو استهلاك بدون زيادة مخزون جاهز)
  const consumeIngredientsDirectly = (productId, qty) => {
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

    patch((d) => ({
      ingredients: deductRecipeFromIngredients(d.ingredients, recipe, quantity),
    }))

    notify(`تم خصم استهلاك ${quantity} قطعة من ${p.name} من مخزون المواد الخام`)
    return { success: true }
  }

  const whatsappLink = (o) => {
    const typeLbl = { pickup: 'استلام من المقهى', dinein: `داخل المقهى${o.table ? ' - طاولة ' + o.table : ''}`, delivery: 'توصيل' }[o.type]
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
      o.note ? `ملاحظات: ${o.note}` : null,
    ].filter((x) => x !== null)
    return `https://wa.me/${db.settings.whatsapp}?text=${encodeURIComponent(lines.join('\n'))}`
  }

  const reservationLink = (r) => {
    const t = [
      `*طلب حجز — ${db.settings.name}*`, '',
      `الاسم: ${r.name}`, `الجوال: ${r.phone}`, `التاريخ: ${r.date}`, `الوقت: ${r.time}`, `عدد الأشخاص: ${r.guests}`,
      r.notes ? `ملاحظات: ${r.notes}` : null,
    ].filter(Boolean)
    return `https://wa.me/${db.settings.whatsapp}?text=${encodeURIComponent(t.join('\n'))}`
  }

  const setOrderStatus = (id, status) => patch((d) => {
    const o = d.orders.find((x) => x.id === id)
    if (!o || o.status === status) return {}
    let customers = d.customers
    // إذا تم إلغاء الطلب: خصم النقاط التي كسبها عند الدفع
    if (status === 'ملغي' && o.status !== 'ملغي' && o.customerId && (o.pointsEarned || 0) > 0) {
      customers = customers.map((c) => (c.id === o.customerId ? { ...c, points: Math.max(0, c.points - o.pointsEarned) } : c))
    }
    // إذا تم التراجع عن الإلغاء: إعادة إضافة النقاط
    if (o.status === 'ملغي' && status !== 'ملغي' && o.customerId && (o.pointsEarned || 0) > 0) {
      customers = customers.map((c) => (c.id === o.customerId ? { ...c, points: c.points + o.pointsEarned } : c))
    }
    return { orders: d.orders.map((x) => (x.id === id ? { ...x, status } : x)), customers }
  })

  const addReservation = (r) => {
    const res = { ...r, id: uid(), status: 'بانتظار التأكيد', createdAt: Date.now() }
    patch((d) => ({ reservations: [res, ...d.reservations] }))
    return res
  }

  // ---------- Generic CRUD for admin ----------
  const crud = (key) => ({
    save: (item) => patch((d) => ({
      [key]: d[key].some((x) => x.id === item.id) ? d[key].map((x) => (x.id === item.id ? item : x)) : [...d[key], { ...item, id: uid() }],
    })),
    remove: (id) => patch((d) => ({ [key]: d[key].filter((x) => x.id !== id) })),
    adjustStock: (id, delta) => patch((d) => ({
      [key]: d[key].map((x) => (x.id === id ? { ...x, stock: Math.max(0, Math.round(((Number(x.stock) || 0) + delta) * 100) / 100) } : x)),
    })),
  })

  const api = useMemo(() => ({
    products: crud('products'),
    ingredients: crud('ingredients'),
    coupons: crud('coupons'),
    offers: crud('offers'),
    categories: crud('categories'),
    customers: crud('customers'),
    reservations: crud('reservations'),
  }), []) // eslint-disable-line

  const saveSettings = (s) => patch((d) => ({ settings: { ...d.settings, ...s } }))

  const resetAll = () => {
    localStorage.removeItem(KEY)
    localStorage.removeItem('kifaf.db.v3')
    const fresh = seed()
    setDb(fresh)
    fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fresh),
    }).catch(() => {})
  }

  const value = {
    db, user, isAdmin, cart, cartLines, cartCount, cartSubtotal, cartOpen, setCartOpen, toast,
    addToCart, setQty, signup, login, logout, resetPassword, updateCustomerPassword, applyCoupon, placeOrder, whatsappLink, reservationLink,
    setOrderStatus, addReservation, api, saveSettings, resetAll, notify,
    getProductAvailability, produceProductBatch, consumeIngredientsDirectly,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const money = (n) => (
  <span className="money" dir="ltr">
    <span className="riyal-symbol" role="img" aria-label="ريال سعودي" />
    <bdi>{formatAmount(n)}</bdi>
  </span>
)
