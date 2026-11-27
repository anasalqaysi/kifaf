import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { calculateOrderTotal, formatAmount } from './pricing.js'
import {
  calculateRecipeConsumption,
  getMaxServings,
  deductRecipeFromIngredients,
  deductOrderIngredients,
} from './inventory.js'

import { playOrderChime } from './audio.js'
import { supabase, isSupabaseConfigured } from './supabase.js'
import {
  sendCustomerNotification,
  getOrderStatusNotification,
} from './notifications.js'
import { DEFAULT_DELIVERY_ZONES, DEFAULT_BRANCH_COORDS } from './deliveryZones.js'
import { DEFAULT_PAYMENT_SETTINGS } from './paymentMethods.js'
import { persistOrder, requireQuery } from './orderPersistence.js'
import { parseOrderNotes } from './orderNotes.js'
import { normalizeDigits, isValidSaudiPhone, formatSaudiPhone } from './phoneUtils.js'
export { normalizeDigits, isValidSaudiPhone, formatSaudiPhone } from './phoneUtils.js'
import { hashPassword, verifyPassword, generateSecureId } from './cryptoUtils.js'
/**
 * طبقة البيانات: تدعم إدارة المنتجات والمواد الخام ووصفات التحضير ونسب الاستهلاك
 * مع ربط سحابي فوري ومباشر بـ Supabase (قاعدة بيانات PostgreSQL + Realtime)
 */

export const ADMIN_PHONES = ['0502039414', '0552346179']

const KEY = 'kifaf.db.v5'
const uid = () => generateSecureId(12)

const computeSessionProof = (customer) => {
  if (!customer?.id || !customer?.pass || !String(customer.pass).startsWith('sha256:')) return ''
  return `${customer.id}:${String(customer.pass).slice(7, 39)}`
}

const seed = () => ({
  settings: {
    name: 'كفاف',
    whatsapp: '966500000000',
    pointsPerRiyal: 1,
    redeemPoints: 100,
    redeemValue: 10,
    address: 'جازان',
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
    { id: 'd3qcl1fi', name: 'أنس', phone: '0502039414', pass: '', points: 0, role: 'admin', createdAt: Date.now() },
    { id: '548r6lmg', name: 'فاطمة', phone: '0552346179', pass: '', points: 0, role: 'admin', createdAt: Date.now() },
    { id: 'c1', name: 'عميل تجريبي', phone: '0551111111', pass: '', points: 20, role: 'customer', createdAt: Date.now() },
  ],
  orders: [],
  coupons: [
    { id: 'k1', code: 'WELCOME10', type: 'percent', value: 10, minOrder: 30, active: true, uses: 0 },
    { id: 'k2', code: 'KAFAF5', type: 'fixed', value: 5, minOrder: 20, active: true, uses: 0 },
  ],
  offers: [
    { id: 'o1', title: 'اشترِ 2 واحصل على كرواسون مجاناً', desc: 'على أي مشروبين ساخنين من 7 إلى 11 صباحاً.', badge: 'عرض الصباح', active: true },
    { id: 'o2', title: 'نقاط مضاعفة يوم الخميس', desc: 'كل طلب يوم الخميس يمنحك ضعف النقاط.', badge: 'ولاء', active: true },
    { id: 'o3', title: 'خصم 10% لأول طلب', desc: 'استخدم الكود WELCOME10 عند إتمام الطلب.', badge: 'عميل جديد', active: true },
  ],
  deliveryZones: DEFAULT_DELIVERY_ZONES,
  deliverySettings: {
    branchCoords: DEFAULT_BRANCH_COORDS,
    defaultDeliveryFee: 10,
    allowOutsideDelivery: false,
    outsideDeliveryFee: 25,
  },
  paymentSettings: { ...DEFAULT_PAYMENT_SETTINGS },
  notifications: [],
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
        deliveryZones: Array.isArray(parsed.deliveryZones) ? parsed.deliveryZones : s.deliveryZones,
        deliverySettings: parsed.deliverySettings ? { ...s.deliverySettings, ...parsed.deliverySettings } : s.deliverySettings,
        paymentSettings: parsed.paymentSettings ? { ...s.paymentSettings, ...parsed.paymentSettings } : s.paymentSettings,
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      }
    }
  } catch { /* ignore */ }
  return seed()
}

// دالات تحويل البيانات بين Supabase ونموذج التطبيق
function mapDbOrder(row) {
  if (!row) return null

  const { mapLink, deliveryLocation, address, deliveryZone, note: cleanNote } = parseOrderNotes(row.notes || '')

  return {
    id: String(row.id),
    no: row.order_number || (1000 + (typeof row.id === 'string' ? parseInt(row.id.replace(/\D/g, '').slice(-3) || '1', 10) : 1)),
    customerId: row.customer_id || null,
    name: row.customer_name || 'عميل كفاف',
    phone: row.customer_phone || '',
    type: row.order_type || 'pickup',
    table: row.table_number || '',
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal) || 0,
    discount: Number(row.discount) || 0,
    pointsDiscount: Number(row.points_discount) || 0,
    pointsUsed: Number(row.points_used) || 0,
    deliveryFee: Number(row.delivery_fee) || 0,
    coupon: row.coupon_code || null,
    total: Number(row.total) || 0,
    status: row.status || 'جديد',
    pointsEarned: Number(row.points_earned) || 0,
    pointsCredited: true,
    paymentMethod: row.payment_method || 'apple_pay',
    note: cleanNote,
    address,
    deliveryLocation,
    deliveryZone,
    mapLink,
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  }
}

function mapDbCustomer(row) {
  if (!row) return null
  const phone = row.phone || ''
  const isAdminPhone = ADMIN_PHONES.includes(phone)
  return {
    id: String(row.id),
    userId: row.user_id || null,
    name: row.name || 'عميل',
    phone,
    email: row.email || '',
    pass: row.password_hash || '',
    points: Number(row.points) || 0,
    role: isAdminPhone ? 'admin' : (row.role || 'customer'),
    needsPasswordChange: Boolean(row.needs_password_change),
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  }
}

function mapDbProduct(row) {
  if (!row) return null
  return {
    id: String(row.id),
    name: row.name,
    desc: row.description || '',
    price: Number(row.price) || 0,
    cat: row.category || 'iced',
    img: row.image || '',
    stock: Number(row.stock) || 0,
    minStock: Number(row.min_stock) || 0,
    active: true,
    recipe: Array.isArray(row.recipe) ? row.recipe : [],
  }
}

function mapDbIngredient(row) {
  if (!row) return null
  return {
    id: String(row.id),
    name: row.name,
    unit: row.unit,
    stock: Number(row.stock) || 0,
    minStock: Number(row.min_stock) || 0,
    costPerUnit: Number(row.cost_per_unit) || 0,
  }
}

function mapDbCoupon(row) {
  if (!row) return null
  return {
    id: String(row.id),
    code: row.code,
    type: row.type || 'percent',
    value: Number(row.value) || 0,
    minOrder: Number(row.min_order) || 0,
    active: row.active !== false,
    uses: Number(row.uses) || 0,
  }
}


function mapDbSettings(row) {
  if (!row) return null
  return {
    name: row.name || 'كفاف',
    whatsapp: row.whatsapp || '966500000000',
    pointsPerRiyal: Number(row.points_per_riyal) || 1,
    redeemPoints: Number(row.redeem_points) || 100,
    redeemValue: Number(row.redeem_value) || 10,
    address: row.address || 'جازان',
    hours: row.hours || 'يومياً من 7 صباحاً حتى 1 بعد منتصف الليل',
  }
}

const Ctx = createContext(null)
export const useStore = () => useContext(Ctx)


export const STATUSES = ['جديد', 'قيد التحضير', 'جاهز للاستلام', 'خرج للتوصيل', 'مكتمل', 'ملغي']

// تشغيل استعلامات Supabase بأمان تام وتجنب خطأ ".catch is not a function" الخاص بـ PostgrestBuilder
function safeSb(promiseLike) {
  return Promise.resolve(promiseLike).then(
    (res) => {
      if (res?.error) console.error('Supabase response error:', res.error)
      return res
    },
    (error) => {
      console.error('Supabase query error:', error)
      return { error }
    }
  )
}

export function StoreProvider({ children }) {
  const [db, setDb] = useState(load)
  const [cart, setCart] = useState(() => {
    try {
      const saved = sessionStorage.getItem('kifaf.cart')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  const [cartOpen, setCartOpen] = useState(() => {
    try {
      return sessionStorage.getItem('kifaf.cart_open') === '1'
    } catch {
      return false
    }
  })
  const [toast, setToast] = useState(null)
  const placingOrderRef = useRef(false)

  // حفظ السلة وحالتها في التخزين المؤقت لتجنب فقدانها عند تحديث الصفحة
  useEffect(() => {
    try {
      sessionStorage.setItem('kifaf.cart', JSON.stringify(cart))
      sessionStorage.setItem('kifaf.cart_open', cartOpen ? '1' : '0')
    } catch {}
  }, [cart, cartOpen])

  // عزل جلسة تسجيل الدخول لكل نافذة/متصفح على حدة
  const [sessionId, setSessionId] = useState(() => {
    try {
      return sessionStorage.getItem('kifaf.session') || null
    } catch {
      return null
    }
  })
  const [sessionProof, setSessionProof] = useState(() => {
    try {
      return sessionStorage.getItem('kifaf.session_proof') || ''
    } catch {
      return ''
    }
  })

  const notify = useCallback((msg) => {
    setToast({ msg, id: uid() })
    setTimeout(() => setToast(null), 2800)
  }, [])

  const candidateUser = db.customers.find((c) => c.id === sessionId) || null
  const isAdminCandidate = Boolean(candidateUser && (candidateUser.role === 'admin' || ADMIN_PHONES.includes(candidateUser.phone)))
  const hasValidAdminProof = Boolean(
    candidateUser &&
    computeSessionProof(candidateUser) &&
    sessionProof === computeSessionProof(candidateUser)
  )
  const user = isAdminCandidate ? (hasValidAdminProof ? candidateUser : null) : candidateUser
  const isAdmin = Boolean(user && isAdminCandidate && hasValidAdminProof)
  const userRef = useRef(user)
  useEffect(() => {
    userRef.current = user
  }, [user])

  const patch = useCallback((fn) => setDb((d) => ({ ...d, ...fn(d) })), [])

  // حفظ محلي فوري عند أي تغيير
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(db))
  }, [db])

  // مزامنة فورية في نفس المتصفح عبر storage event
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

  // =========================================================================
  // مزامنة حية وسحابية مع Supabase (Realtime WebSockets + Fast Poller)
  // =========================================================================
  const lastOrderCountRef = useRef(0)
  const pendingStatusUpdatesRef = useRef({})
  const liveChannelRef = useRef(null)

  useEffect(() => {
    if (!isSupabaseConfigured) return

    let isMounted = true

    // 1. جلب البيانات الأولية من Supabase
    const fetchFromSupabase = async () => {
      try {
        const [ordersRes, prodsRes, ingsRes, custsRes, couponsRes, settingsRes] = await Promise.all([
          supabase.from('orders').select('*').order('created_at', { ascending: false }),
          supabase.from('products').select('*'),
          supabase.from('ingredients').select('*'),
          supabase.from('customers').select('*'),
          supabase.from('coupons').select('*'),
          supabase.from('settings').select('*'),
        ])

        if (!isMounted) return

        setDb((prev) => {
          const next = { ...prev }

          if (ordersRes.data && !ordersRes.error) {
            next.orders = ordersRes.data.map(mapDbOrder)
            lastOrderCountRef.current = next.orders.length
          }
          if (prodsRes.data && prodsRes.data.length > 0 && !prodsRes.error) {
            next.products = prodsRes.data.map(mapDbProduct)
          }
          if (ingsRes.data && ingsRes.data.length > 0 && !ingsRes.error) {
            next.ingredients = ingsRes.data.map(mapDbIngredient)
          }
          if (custsRes.data && !custsRes.error) {
            next.customers = custsRes.data.map(mapDbCustomer)
          }
          if (couponsRes.data && couponsRes.data.length > 0 && !couponsRes.error) {
            next.coupons = couponsRes.data.map(mapDbCoupon)
          }
          if (settingsRes.data && settingsRes.data.length > 0 && !settingsRes.error) {
            const defaultRow = settingsRes.data.find((r) => r.id === 'default')
            if (defaultRow) {
              next.settings = { ...prev.settings, ...mapDbSettings(defaultRow) }
            }

            const deliveryRow = settingsRes.data.find((r) => r.id === 'delivery_config')
            if (deliveryRow && deliveryRow.tagline) {
              try {
                const config = JSON.parse(deliveryRow.tagline)
                if (config.zones && Array.isArray(config.zones)) {
                  next.deliveryZones = config.zones
                }
                if (config.deliverySettings) {
                  next.deliverySettings = { ...prev.deliverySettings, ...config.deliverySettings }
                }
              } catch (e) {
                console.error('Error parsing delivery config from Supabase:', e)
              }
            }

            const notifRow = settingsRes.data.find((r) => r.id === 'customer_notifications')
            if (notifRow && notifRow.tagline) {
              try {
                const configNotifs = JSON.parse(notifRow.tagline)
                if (Array.isArray(configNotifs)) {
                  next.notifications = configNotifs
                }
              } catch (e) {
                console.error('Error parsing customer notifications from Supabase:', e)
              }
            }

            const paymentRow = settingsRes.data.find((r) => r.id === 'payment_config')
            if (paymentRow && paymentRow.tagline) {
              try {
                const parsedPayment = JSON.parse(paymentRow.tagline)
                if (parsedPayment && typeof parsedPayment === 'object') {
                  next.paymentSettings = { ...prev.paymentSettings, ...parsedPayment }
                }
              } catch (e) {
                console.error('Error parsing payment config from Supabase:', e)
              }
            }
          }

          return next
        })
      } catch (err) {
        console.error('Supabase initial fetch failed:', err)
      }
    }

    fetchFromSupabase()

    // 2. اشتراك البث اللحظي عبر قنوات Supabase Realtime
    const channel = supabase.channel('kifaf-live-stream')
    liveChannelRef.current = channel

    channel
      .on('broadcast', { event: 'customer_notification' }, ({ payload }) => {
        if (!isMounted || !payload) return
        const notif = payload
        setDb((prev) => {
          const list = prev.notifications || []
          if (list.some((n) => n.id === notif.id)) return prev
          return { ...prev, notifications: [notif, ...list].slice(0, 100) }
        })

        const currentUser = userRef.current
        const isForAll = notif.targetType === 'all'
        let isForMe = isForAll
        if (!isForMe && currentUser) {
          if (notif.customerId && String(notif.customerId) === String(currentUser.id)) isForMe = true
          if (notif.customerPhone && currentUser.phone) {
            const cleanA = String(notif.customerPhone).replace(/\D/g, '')
            const cleanB = String(currentUser.phone).replace(/\D/g, '')
            if (cleanA.endsWith(cleanB) || cleanB.endsWith(cleanA)) isForMe = true
          }
        }

        if (isForMe) {
          sendCustomerNotification({
            title: notif.title,
            body: notif.body,
            url: notif.url,
          })
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (payload) => {
        if (!isMounted) return
        if (payload.eventType === 'INSERT') {
          const newOrder = mapDbOrder(payload.new)
          setDb((prev) => {
            if (prev.orders.some((x) => x.id === newOrder.id)) return prev
            if (userRef.current?.role === 'admin') { try { playOrderChime() } catch {} }
            notify(`طلب جديد #${newOrder.no} من ${newOrder.name}`)
            lastOrderCountRef.current = prev.orders.length + 1
            return { ...prev, orders: [newOrder, ...prev.orders] }
          })
        } else if (payload.eventType === 'UPDATE') {
          const updated = mapDbOrder(payload.new)
          const pending = pendingStatusUpdatesRef.current[updated.id]
          if (pending && (pending.saving || Date.now() - pending.timestamp < 4000)) {
            updated.status = pending.status
          }
          setDb((prev) => {
            const prevOrder = prev.orders.find((x) => x.id === updated.id)
            if (prevOrder && prevOrder.status !== updated.status) {
              const currentUser = userRef.current
              const isMine =
                currentUser &&
                (updated.customerId === currentUser.id ||
                  (currentUser.phone && updated.phone === currentUser.phone))
              if (isMine) {
                const notif = getOrderStatusNotification(updated, updated.status)
                if (notif) {
                  sendCustomerNotification({
                    title: notif.title,
                    body: notif.body,
                    url: notif.url,
                  })
                }
              }
            }
            return {
              ...prev,
              orders: prev.orders.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)),
            }
          })
        } else if (payload.eventType === 'DELETE') {
          setDb((prev) => ({
            ...prev,
            orders: prev.orders.filter((x) => x.id !== String(payload.old.id)),
          }))
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, (payload) => {
        if (!isMounted) return
        if (payload.new?.id === 'delivery_config' && payload.new?.tagline) {
          try {
            const config = JSON.parse(payload.new.tagline)
            setDb((prev) => ({
              ...prev,
              deliveryZones: Array.isArray(config.zones) ? config.zones : prev.deliveryZones,
              deliverySettings: config.deliverySettings ? { ...prev.deliverySettings, ...config.deliverySettings } : prev.deliverySettings,
            }))
          } catch (e) {
            console.error('Error handling realtime delivery config:', e)
          }
        }
        if (payload.new?.id === 'customer_notifications' && payload.new?.tagline) {
          try {
            const parsedNotifs = JSON.parse(payload.new.tagline)
            if (Array.isArray(parsedNotifs)) {
              setDb((prev) => ({ ...prev, notifications: parsedNotifs }))
            }
          } catch (e) {
            console.error('Error handling realtime customer notifications:', e)
          }
        }
        if (payload.new?.id === 'payment_config' && payload.new?.tagline) {
          try {
            const parsedPayment = JSON.parse(payload.new.tagline)
            if (parsedPayment && typeof parsedPayment === 'object') {
              setDb((prev) => ({
                ...prev,
                paymentSettings: { ...prev.paymentSettings, ...parsedPayment },
              }))
            }
          } catch (e) {
            console.error('Error handling realtime payment config:', e)
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, (payload) => {
        if (!isMounted) return
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const c = mapDbCustomer(payload.new)
          setDb((prev) => ({
            ...prev,
            customers: prev.customers.some((x) => x.id === c.id)
              ? prev.customers.map((x) => (x.id === c.id ? c : x))
              : [...prev.customers, c],
          }))
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ingredients' }, (payload) => {
        if (!isMounted) return
        if (payload.eventType === 'DELETE') {
          setDb((prev) => ({ ...prev, ingredients: prev.ingredients.filter((x) => x.id !== String(payload.old.id)) }))
        } else if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const ing = mapDbIngredient(payload.new)
          setDb((prev) => ({
            ...prev,
            ingredients: prev.ingredients.some((x) => x.id === ing.id)
              ? prev.ingredients.map((x) => (x.id === ing.id ? ing : x))
              : [...prev.ingredients, ing],
          }))
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, (payload) => {
        if (!isMounted) return
        setDb((prev) => {
          if (payload.eventType === 'DELETE') {
            return { ...prev, products: prev.products.filter((p) => p.id !== String(payload.old.id)) }
          }
          const product = mapDbProduct(payload.new)
          // Visibility is currently local; don't reset it on a stock event.
          const existing = prev.products.find((p) => p.id === product.id)
          if (existing) product.active = existing.active
          return {
            ...prev,
            products: existing ? prev.products.map((p) => p.id === product.id ? product : p) : [...prev.products, product],
          }
        })
      })
      .subscribe()

    // 3. فحص دوري خفيف وسريع كل 2.5 ثانية (Poller) لضمان التزامن حتى لو قطعت شبكة الجوال أو شاشة القفل
    const pollInterval = setInterval(() => {
      supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false })
        .then(({ data, error }) => {
          if (!isMounted || error || !data) return
          const now = Date.now()
          const serverOrders = data.map(mapDbOrder).map((so) => {
            const pending = pendingStatusUpdatesRef.current[so.id]
            if (pending && (pending.saving || now - pending.timestamp < 4000)) {
              return { ...so, status: pending.status }
            }
            return so
          })

          setDb((prev) => {
            const hasDelta =
              serverOrders.length !== prev.orders.length ||
              serverOrders.some((so, idx) => {
                const lo = prev.orders[idx]
                return !lo || lo.id !== so.id || lo.status !== so.status
              })

            if (hasDelta) {
              if (serverOrders.length > (lastOrderCountRef.current || prev.orders.length)) {
                if (userRef.current?.role === 'admin') { try { playOrderChime() } catch {} }
                notify(`وصل طلب جديد!`)
              }
              lastOrderCountRef.current = serverOrders.length
              return { ...prev, orders: serverOrders }
            }
            return prev
          })
        })
        .catch(() => {})
    }, 2500)

    return () => {
      isMounted = false
      clearInterval(pollInterval)
      supabase.removeChannel(channel)
      liveChannelRef.current = null
    }
  }, [notify])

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
  const loginAttemptsRef = useRef((() => {
    try {
      const saved = sessionStorage.getItem('kifaf.login_attempts')
      return saved ? JSON.parse(saved) : {}
    } catch {
      return {}
    }
  })())
  const pendingSignupRef = useRef((() => {
    try {
      const saved = sessionStorage.getItem('kifaf.pending_signup')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })())
  const localRecoveryCodesRef = useRef({})

  const setPendingSignup = (data) => {
    pendingSignupRef.current = data
    try {
      if (data) sessionStorage.setItem('kifaf.pending_signup', JSON.stringify(data))
      else sessionStorage.removeItem('kifaf.pending_signup')
    } catch {}
  }

  const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim())

  const saveLoginAttempts = (nextAttempts) => {
    loginAttemptsRef.current = nextAttempts
    try {
      sessionStorage.setItem('kifaf.login_attempts', JSON.stringify(nextAttempts))
    } catch {}
  }

  const establishSession = useCallback((customer) => {
    const proof = computeSessionProof(customer)
    setSessionId(customer.id)
    setSessionProof(proof)
    try {
      sessionStorage.setItem('kifaf.session', customer.id)
      sessionStorage.setItem('kifaf.session_proof', proof)
      sessionStorage.removeItem('last_active_order_id')
      localStorage.removeItem('kifaf.last_active_order_id')
      localStorage.removeItem('kifaf.customer_order_ids')
    } catch {}
  }, [])

  // مزامنة تسجيل الدخول عبر Google OAuth أو جلسات Supabase Auth
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase?.auth?.onAuthStateChange) return
    const { data: sub } = supabase.auth.onAuthStateChange(async (event, session) => {
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user) {
        const authUser = session.user
        const email = String(authUser.email || '').trim().toLowerCase()
        if (!email) return
        setDb((prev) => {
          const existing = prev.customers.find(
            (c) => (c.userId && c.userId === authUser.id) || (c.email && c.email.toLowerCase() === email)
          )
          if (existing) {
            setTimeout(() => establishSession(existing), 0)
            return prev
          }
          const metaName = authUser.user_metadata?.full_name || authUser.user_metadata?.name || email.split('@')[0]
          const metaPhone = formatSaudiPhone(authUser.user_metadata?.phone || '')
          const newCust = {
            id: uid(),
            userId: authUser.id,
            name: metaName,
            phone: isValidSaudiPhone(metaPhone) ? metaPhone : '',
            email,
            pass: `sha256:${generateSecureId(64)}`,
            points: 20,
            role: 'customer',
            createdAt: Date.now(),
            needsPasswordChange: false,
          }
          safeSb(supabase.from('customers').upsert({
            id: newCust.id,
            user_id: authUser.id,
            name: newCust.name,
            phone: newCust.phone || null,
            email: newCust.email,
            password_hash: newCust.pass,
            points: newCust.points,
            role: newCust.role,
            needs_password_change: false,
          }))
          setTimeout(() => {
            establishSession(newCust)
            notify('مرحباً بك عبر Google! رُبط حسابك بنجاح')
          }, 0)
          return { ...prev, customers: [...prev.customers, newCust] }
        })
      }
    })
    return () => sub?.subscription?.unsubscribe?.()
  }, [establishSession, notify])

  const loginWithGoogle = async (redirectPath = '/account') => {
    if (!isSupabaseConfigured || !supabase?.auth) {
      return 'تسجيل الدخول عبر Google يتطلب تفعيل ربط Supabase في إعدادات البيئة'
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${origin}${redirectPath}`,
      },
    })
    if (error) {
      console.error('[loginWithGoogle error]', error)
      return 'تعذر بدء تسجيل الدخول عبر Google، تأكد من تفعيل Google Provider في Supabase'
    }
    return null
  }

  /**
   * الخطوة 1 لفتح الحساب: التحقق من البيانات وإرسال رمز التحقق (OTP) للبريد الإلكتروني لمنع الإيميلات الوهمية
   */
  const startSignupWithEmailOtp = async ({ name, phone, email, pass }) => {
    const cleanPhone = formatSaudiPhone(phone)
    const cleanEmail = String(email || '').trim().toLowerCase()
    if (!name || !name.trim()) return { error: 'يرجى إدخال الاسم الكامل' }
    if (!isValidSaudiPhone(cleanPhone)) return { error: 'يرجى إدخال رقم جوال سعودي صحيح يبدأ بـ 05 (10 أرقام)' }
    if (!isValidEmail(cleanEmail)) return { error: 'يرجى إدخال بريد إلكتروني صحيح لإرسال رمز التحقق' }
    if (db.customers.some((c) => c.phone === cleanPhone)) return { error: 'رقم الجوال مسجّل مسبقاً، يمكنك تسجيل الدخول به' }
    if (db.customers.some((c) => c.email && c.email.toLowerCase() === cleanEmail)) {
      return { error: 'البريد الإلكتروني مسجّل مسبقاً، يمكنك تسجيل الدخول أو استعادة كلمة المرور' }
    }
    if (!pass || String(pass).length < 4) return { error: 'كلمة المرور يجب ألا تقل عن 4 خانات' }

    const localOtp = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))
    setPendingSignup({
      name: name.trim(),
      phone: cleanPhone,
      email: cleanEmail,
      pass: String(pass),
      localOtp,
      expiresAt: Date.now() + 15 * 60 * 1000,
    })

    if (isSupabaseConfigured && supabase?.auth) {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
          data: { name: name.trim(), phone: cleanPhone },
        },
      })
      if (error) {
        console.error('[startSignupWithEmailOtp error]', error)
        return { error: 'تعذر إرسال رمز التحقق للبريد الإلكتروني، تأكد من صحة البريد وإعدادات SMTP في Supabase' }
      }
    }

    notify(`تم إرسال رمز التحقق إلى ${cleanEmail}`)
    return { ok: true, email: cleanEmail }
  }

  /**
   * الخطوة 2 لفتح الحساب: تأكيد رمز التحقق (OTP) المرسل للإيميل وإنشاء الحساب رسمياً
   */
  const verifySignupEmailOtp = async ({ email, code }) => {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanCode = normalizeDigits(String(code || '')).replace(/\D/g, '')
    const pending = pendingSignupRef.current

    if (!pending || pending.email !== cleanEmail) {
      return 'انتهت جلسة التسجيل، يرجى إعادة طلب رمز التحقق'
    }
    if (Date.now() > pending.expiresAt) {
      setPendingSignup(null)
      return 'انتهت صلاحية رمز التحقق، يرجى طلب رمز جديد'
    }
    if (!cleanCode || cleanCode.length < 6) {
      return 'يرجى إدخال رمز التحقق المرسل إلى بريدك الإلكتروني'
    }

    let verifiedUserId = null
    if (isSupabaseConfigured && supabase?.auth) {
      let verifyRes = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: 'email',
      })
      if (verifyRes.error) {
        verifyRes = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanCode,
          type: 'signup',
        })
      }
      if (verifyRes.error) {
        return 'رمز التحقق غير صحيح أو منتهي الصلاحية، يرجى التأكد من الرمز المرسل لبريدك'
      }
      verifiedUserId = verifyRes.data?.user?.id || null
      await supabase.auth.updateUser({ password: pending.pass }).catch(() => {})
    } else if (cleanCode !== pending.localOtp) {
      return 'رمز التحقق غير صحيح'
    }

    const hashedPassword = await hashPassword(pending.pass, pending.phone)
    const c = {
      id: uid(),
      userId: verifiedUserId,
      name: pending.name,
      phone: pending.phone,
      email: pending.email,
      pass: hashedPassword,
      points: 20,
      role: ADMIN_PHONES.includes(pending.phone) ? 'admin' : 'customer',
      createdAt: Date.now(),
      needsPasswordChange: false,
    }

    setPendingSignup(null)
    patch((d) => ({ customers: [...d.customers, c] }))
    establishSession(c)
    notify('تم توثيق بريدك الإلكتروني بنجاح! حصلت على 20 نقطة ترحيبية')

    if (isSupabaseConfigured && supabase) {
      safeSb(supabase.from('customers').upsert({
        id: c.id,
        user_id: verifiedUserId,
        name: c.name,
        phone: c.phone,
        email: c.email,
        password_hash: c.pass,
        points: c.points,
        role: c.role,
        needs_password_change: false,
      }))
    }
    return null
  }

  const signup = async ({ name, phone, email = '', pass }) => {
    const cleanPhone = formatSaudiPhone(phone)
    const cleanEmail = String(email || '').trim().toLowerCase()
    if (!isValidSaudiPhone(cleanPhone)) return 'يرجى إدخال رقم جوال سعودي صحيح يبدأ بـ 05 (10 أرقام)'
    if (db.customers.some((c) => c.phone === cleanPhone)) return 'رقم الجوال مسجّل مسبقاً، يمكنك تسجيل الدخول به'
    if (cleanEmail && db.customers.some((c) => c.email && c.email.toLowerCase() === cleanEmail)) {
      return 'البريد الإلكتروني مسجّل مسبقاً، يمكنك تسجيل الدخول به'
    }
    if (!name || !name.trim()) return 'يرجى إدخال الاسم'
    if (!pass || String(pass).length < 4) return 'كلمة المرور يجب ألا تقل عن 4 خانات'

    const hashedPassword = await hashPassword(pass, cleanPhone)
    const c = {
      id: uid(),
      name: name.trim(),
      phone: cleanPhone,
      email: cleanEmail,
      pass: hashedPassword,
      points: 20,
      role: ADMIN_PHONES.includes(cleanPhone) ? 'admin' : 'customer',
      createdAt: Date.now(),
      needsPasswordChange: false,
    }

    patch((d) => ({ customers: [...d.customers, c] }))
    establishSession(c)
    notify('مرحباً بك! حصلت على 20 نقطة ترحيبية')

    // حفظ العميل في Supabase مع كلمة المرور المشفرة
    if (isSupabaseConfigured && supabase) {
      safeSb(supabase.from('customers').upsert({
        id: c.id,
        name: c.name,
        phone: c.phone,
        email: c.email || null,
        password_hash: c.pass,
        points: c.points,
        role: c.role,
        needs_password_change: false,
      }))
    }

    return null
  }

  const login = async ({ phone, email, identifier, pass }) => {
    const rawId = String(identifier || phone || email || '').trim()
    const isEmailLogin = rawId.includes('@')
    const cleanPhone = isEmailLogin ? '' : formatSaudiPhone(rawId)
    const cleanEmail = isEmailLogin ? rawId.toLowerCase() : ''
    const throttleKey = isEmailLogin ? cleanEmail : cleanPhone
    const rawPass = String(pass || '').trim()
    const now = Date.now()

    const attempt = loginAttemptsRef.current[throttleKey] || { count: 0, lockedUntil: 0 }

    if (attempt.lockedUntil > now) {
      const remainingSecs = Math.ceil((attempt.lockedUntil - now) / 1000)
      return `تم إيقاف محاولات الدخول مؤقتاً لحماية الحساب من التخمين. يرجى الانتظار ${remainingSecs} ثانية.`
    }

    const c = db.customers.find((x) =>
      isEmailLogin
        ? (x.email && x.email.toLowerCase() === cleanEmail)
        : x.phone === cleanPhone
    )
    const isMatch = c ? await verifyPassword(rawPass, c.pass, c.phone) : false

    if (!c || !isMatch) {
      const nextCount = attempt.count + 1
      if (nextCount >= 5) {
        saveLoginAttempts({ ...loginAttemptsRef.current, [throttleKey]: { count: 0, lockedUntil: now + 60000 } })
        return 'تم إيقاف محاولات الدخول مؤقتاً لمدة دقيقة بسبب تكرار كلمة المرور الخاطئة لحماية حسابك.'
      }
      saveLoginAttempts({ ...loginAttemptsRef.current, [throttleKey]: { count: nextCount, lockedUntil: 0 } })
      return `بيانات الدخول غير صحيحة، يرجى التأكد من البيانات وكلمة المرور (المحاولات المتبقية: ${5 - nextCount})`
    }

    // ترقية تلقائية لأي كلمة مرور قديمة مخزنة كنص صريح إلى تجزئة مشفرة في Supabase
    let effectiveCustomer = c
    if (!String(c.pass).startsWith('sha256:')) {
      const upgraded = await hashPassword(rawPass, c.phone)
      effectiveCustomer = { ...c, pass: upgraded }
      patch((d) => ({
        customers: d.customers.map((x) => (x.id === c.id ? effectiveCustomer : x)),
      }))
      if (isSupabaseConfigured && supabase) {
        safeSb(supabase.from('customers').update({ password_hash: upgraded }).eq('id', c.id))
      }
    }

    const nextAttempts = { ...loginAttemptsRef.current }
    delete nextAttempts[throttleKey]
    saveLoginAttempts(nextAttempts)
    establishSession(effectiveCustomer)
    return null
  }

  const logout = () => {
    setSessionId(null)
    setSessionProof('')
    if (isSupabaseConfigured && supabase?.auth) {
      supabase.auth.signOut().catch(() => {})
    }
    try {
      sessionStorage.removeItem('kifaf.session')
      sessionStorage.removeItem('kifaf.session_proof')
      sessionStorage.removeItem('last_active_order_id')
      localStorage.removeItem('kifaf.last_active_order_id')
      localStorage.removeItem('kifaf.customer_order_ids')
    } catch {}
  }

  /**
   * إرسال رمز ورابط استعادة كلمة المرور للبريد الإلكتروني المسجل للعميل
   */
  const requestEmailPasswordReset = async ({ emailOrPhone }) => {
    const raw = String(emailOrPhone || '').trim()
    if (!raw) return { error: 'يرجى إدخال البريد الإلكتروني أو رقم الجوال المسجل' }
    let targetCustomer = null
    if (raw.includes('@')) {
      const cleanEmail = raw.toLowerCase()
      targetCustomer = db.customers.find((c) => c.email && c.email.toLowerCase() === cleanEmail)
    } else {
      const cleanPhone = formatSaudiPhone(raw)
      targetCustomer = db.customers.find((c) => c.phone === cleanPhone)
    }
    if (!targetCustomer) {
      return { error: 'لم نجد حساباً مسجلاً بهذه البيانات، يرجى التأكد من البريد الإلكتروني أو رقم الجوال' }
    }
    if (!targetCustomer.email) {
      return { error: 'هذا الحساب غير مربوط ببريد إلكتروني بعد' }
    }

    const targetEmail = targetCustomer.email.toLowerCase()
    const localCode = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))
    localRecoveryCodesRef.current[targetEmail] = {
      code: localCode,
      customerId: targetCustomer.id,
      expiresAt: Date.now() + 15 * 60 * 1000,
    }

    if (isSupabaseConfigured && supabase?.auth) {
      const origin = typeof window !== 'undefined' ? window.location.origin : ''
      const { error } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: `${origin}/reset-password?email=${encodeURIComponent(targetEmail)}`,
      })
      if (error) {
        console.error('[requestEmailPasswordReset error]', error)
        return { error: 'تعذر إرسال رسالة الاستعادة حالياً، يرجى التحقق من إعدادات البريد (SMTP) في Supabase' }
      }
    }

    notify('تم إرسال رمز ورابط استعادة كلمة المرور إلى بريدك الإلكتروني')
    return { ok: true, email: targetEmail }
  }

  /**
   * التحقق من رمز الاستعادة (أو جلسة رابط الاستعادة) وتعيين كلمة المرور الجديدة للعميل
   */
  const confirmEmailPasswordReset = async ({ email, code = '', newPass, viaRecoveryLink = false }) => {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanCode = normalizeDigits(String(code || '')).replace(/\D/g, '')
    const newP = String(newPass || '').trim()

    if (!newP || newP.length < 4) {
      return 'كلمة المرور الجديدة يجب ألا تقل عن 4 خانات'
    }

    let targetCustomer = cleanEmail
      ? db.customers.find((c) => c.email && c.email.toLowerCase() === cleanEmail)
      : null

    if (isSupabaseConfigured && supabase?.auth) {
      if (!viaRecoveryLink) {
        if (!cleanCode || cleanCode.length < 6) {
          return 'يرجى إدخال رمز التحقق المرسل لبريدك الإلكتروني'
        }
        let verifyRes = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanCode,
          type: 'recovery',
        })
        if (verifyRes.error) {
          verifyRes = await supabase.auth.verifyOtp({
            email: cleanEmail,
            token: cleanCode,
            type: 'email',
          })
        }
        if (verifyRes.error) {
          return 'رمز التحقق غير صحيح أو منتهي الصلاحية'
        }
      } else {
        const { data: sessionData } = await supabase.auth.getSession()
        const sessionEmail = sessionData?.session?.user?.email?.toLowerCase()
        if (sessionEmail && !targetCustomer) {
          targetCustomer = db.customers.find((c) => c.email && c.email.toLowerCase() === sessionEmail)
        }
      }
      await supabase.auth.updateUser({ password: newP }).catch(() => {})
    } else if (!viaRecoveryLink) {
      const rec = localRecoveryCodesRef.current[cleanEmail]
      if (!rec || Date.now() > rec.expiresAt || rec.code !== cleanCode) {
        return 'رمز التحقق غير صحيح أو منتهي الصلاحية'
      }
    }

    if (!targetCustomer) {
      return 'لم يتم العثور على الحساب المرتبط بهذا البريد الإلكتروني'
    }

    const hashedNewP = await hashPassword(newP, targetCustomer.phone)
    const updatedCustomer = { ...targetCustomer, pass: hashedNewP, needsPasswordChange: false }

    patch((d) => ({
      customers: d.customers.map((c) => (c.id === targetCustomer.id ? updatedCustomer : c)),
    }))

    if (isSupabaseConfigured && supabase) {
      safeSb(supabase.from('customers').update({
        password_hash: hashedNewP,
        needs_password_change: false,
      }).eq('id', targetCustomer.id))
    }

    delete localRecoveryCodesRef.current[cleanEmail]
    establishSession(updatedCustomer)
    notify('تم تعيين كلمة المرور الجديدة وتسجيل دخولك بنجاح!')
    return null
  }

  const updateCustomerPassword = async ({ customerId, currentPass, newPass, isForced = false }) => {
    try {
      if (!user || (user.id !== customerId && !isAdmin)) return 'غير مصرح بهذه العملية'
      const cust = db.customers.find((c) => c.id === customerId)
      if (!cust) return 'المستخدم غير موجود'
      const curP = String(currentPass || '').trim()
      const newP = String(newPass || '').trim()

      const canForce = isForced && cust.needsPasswordChange
      if (!canForce) {
        const isCurrentValid = await verifyPassword(curP, cust.pass, cust.phone)
        if (!isCurrentValid) {
          return 'كلمة المرور الحالية غير صحيحة'
        }
      }
      if (!newP || newP.length < 4) {
        return 'كلمة المرور الجديدة يجب ألا تقل عن 4 خانات'
      }
      const isSame = await verifyPassword(newP, cust.pass, cust.phone)
      if (isSame) {
        return 'كلمة المرور الجديدة يجب أن تكون مختلفة عن الحالية'
      }

      const hashedNewP = await hashPassword(newP, cust.phone)
      const updatedCustomer = { ...cust, pass: hashedNewP, needsPasswordChange: false }

      patch((d) => ({
        customers: d.customers.map((c) =>
          c.id === customerId ? updatedCustomer : c
        ),
      }))
      if (user.id === customerId) {
        const newProof = computeSessionProof(updatedCustomer)
        setSessionProof(newProof)
        try { sessionStorage.setItem('kifaf.session_proof', newProof) } catch {}
      }

      if (isSupabaseConfigured && supabase) {
        safeSb(supabase.from('customers').update({
          password_hash: hashedNewP,
          needs_password_change: false,
        }).eq('id', customerId))
      }

      notify('تم تحديث كلمة المرور وحفظها بحسابك بنجاح')
      return null
    } catch (err) {
      console.error('[updateCustomerPassword error]', err)
      return 'حدث خطأ أثناء حفظ كلمة المرور'
    }
  }

  const resetPassword = async ({ phone, pass }) => {
    try {
      if (!isAdmin) return 'غير مصرح بإعادة تعيين كلمة المرور إلا عبر الإدارة'
      const cleanPhone = formatSaudiPhone(phone)
      if (ADMIN_PHONES.includes(cleanPhone)) {
        return 'لا يمكن إعادة تعيين كلمة مرور الإدارة بهذه الطريقة'
      }
      const custIndex = db.customers.findIndex((x) => x.phone === cleanPhone)
      if (custIndex === -1) return 'رقم الجوال غير مسجل لدينا'
      if (db.customers[custIndex]?.role === 'admin') {
        return 'لا يمكن إعادة تعيين كلمة مرور الإدارة بهذه الطريقة'
      }
      const p = String(pass || '').trim()
      if (!p || p.length < 6) return 'كلمة المرور المؤقتة يجب ألا تقل عن 6 خانات'

      const hashedP = await hashPassword(p, cleanPhone)

      patch((d) => ({
        customers: d.customers.map((c, i) => i === custIndex ? { ...c, pass: hashedP, needsPasswordChange: true } : c),
      }))

      if (isSupabaseConfigured && supabase) {
        safeSb(supabase.from('customers').update({
          password_hash: hashedP,
          needs_password_change: true,
        }).eq('phone', cleanPhone))
      }

      notify('تم تغيير كلمة المرور بنجاح! يمكنك الآن تسجيل الدخول')
      return null
    } catch (err) {
      console.error('[resetPassword error]', err)
      return 'حدث خطأ أثناء إعادة تعيين كلمة المرور'
    }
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

  // ---------- Generic CRUD for admin ----------
  const crud = (key) => ({
    save: async (item) => {
      if (!isAdmin) return
      // Generate once so local and cloud records always share the same ID.
      item = { ...item, id: item.id || uid() }
      if (key === 'customers' && item.pass && !String(item.pass).startsWith('sha256:')) {
        item = { ...item, pass: await hashPassword(item.pass) }
      }
      patch((d) => ({
        [key]: d[key].some((x) => x.id === item.id) ? d[key].map((x) => (x.id === item.id ? item : x)) : [...d[key], item],
      }))
      if (isSupabaseConfigured) {
        if (key === 'products') {
          safeSb(supabase.from('products').upsert({
            id: item.id,
            name: item.name,
            description: item.desc || '',
            price: item.price,
            category: item.cat || 'iced',
            image: item.img || '',
            stock: item.stock || 0,
            min_stock: item.minStock || 0,
            recipe: item.recipe || [],
          }))
        } else if (key === 'ingredients') {
          safeSb(supabase.from('ingredients').upsert({
            id: item.id,
            name: item.name,
            unit: item.unit,
            stock: item.stock || 0,
            min_stock: item.minStock || 0,
            cost_per_unit: item.costPerUnit || 0,
          }))
        } else if (key === 'coupons') {
          safeSb(supabase.from('coupons').upsert({
            id: item.id,
            code: item.code,
            type: item.type || 'percent',
            value: item.value || 0,
            min_order: item.minOrder || 0,
            active: item.active !== false,
            uses: item.uses || 0,
          }))
        } else if (key === 'customers') {
          safeSb(supabase.from('customers').upsert({
            id: item.id,
            name: item.name,
            phone: item.phone,
            password_hash: item.pass,
            points: item.points || 0,
            role: item.role || 'customer',
            needs_password_change: Boolean(item.needsPasswordChange),
          }))
        }
      }
    },
    remove: (id) => {
      if (!isAdmin) return
      patch((d) => ({ [key]: d[key].filter((x) => x.id !== id) }))
      if (isSupabaseConfigured && ['products', 'ingredients', 'coupons', 'customers'].includes(key)) {
        safeSb(supabase.from(key).delete().eq('id', id))
      }
    },
    adjustStock: (id, delta) => {
      if (!isAdmin) return
      const item = db[key].find((x) => x.id === id)
      if (!item) return
      const newStock = Math.max(0, Math.round(((Number(item.stock) || 0) + Number(delta)) * 100) / 100)
      patch((d) => ({ [key]: d[key].map((x) => x.id === id ? { ...x, stock: newStock } : x) }))
      // Keep network writes outside React state updaters, which can run twice.
      if (isSupabaseConfigured && ['products', 'ingredients'].includes(key)) {
        safeSb(supabase.from(key).update({ stock: newStock }).eq('id', id))
      }
    },
  })

  const api = {
    products: crud('products'),
    ingredients: crud('ingredients'),
    coupons: crud('coupons'),
    offers: crud('offers'),
    categories: crud('categories'),
    customers: crud('customers'),
  }

  const saveSettings = async (s) => {
    if (!isAdmin) return
    patch((d) => ({ settings: { ...d.settings, ...s } }))
    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from('settings').upsert({
          id: 'default',
          name: s.name,
          whatsapp: s.whatsapp,
          hours: s.hours,
          points_per_riyal: s.pointsPerRiyal,
          redeem_points: s.redeemPoints,
          redeem_value: s.redeemValue,
        })
        if (error) console.error('Error saving settings to Supabase:', error)
      } catch (err) {
        console.error('Exception saving settings to Supabase:', err)
      }
    }
  }

  const syncDeliveryConfigToSupabase = async (zones, dSettings) => {
    if (!isSupabaseConfigured || !supabase) return
    try {
      const payload = JSON.stringify({
        zones,
        deliverySettings: dSettings,
        updatedAt: Date.now(),
      })
      const { error } = await supabase.from('settings').upsert({
        id: 'delivery_config',
        name: 'delivery_config',
        tagline: payload,
      })
      if (error) {
        console.error('Failed to sync delivery config to Supabase:', error)
      }
    } catch (e) {
      console.error('Failed to sync delivery config to Supabase:', e)
    }
  }

  const refreshDeliveryConfig = async () => {
    if (!isSupabaseConfigured || !supabase) return
    try {
      const { data, error } = await supabase.from('settings').select('*').eq('id', 'delivery_config')
      if (error || !data || data.length === 0) return
      const row = data[0]
      if (row.tagline) {
        const config = JSON.parse(row.tagline)
        setDb((prev) => ({
          ...prev,
          deliveryZones: Array.isArray(config.zones) ? config.zones : prev.deliveryZones,
          deliverySettings: config.deliverySettings ? { ...prev.deliverySettings, ...config.deliverySettings } : prev.deliverySettings,
        }))
      }
    } catch (e) {
      console.error('Failed to refresh delivery config:', e)
    }
  }

  const saveDeliveryZones = async (zones) => {
    if (!isAdmin) return
    const currentSettings = db.deliverySettings || {}
    patch(() => ({ deliveryZones: zones }))
    await syncDeliveryConfigToSupabase(zones, currentSettings)
    notify('تم حفظ نطاقات التوصيل وتحديث الأسعار بنجاح')
  }

  const saveDeliveryZone = async (zone) => {
    if (!isAdmin) return
    const current = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    const idx = current.findIndex((x) => x.id === zone.id)
    const updated = idx >= 0 ? current.map((x) => (x.id === zone.id ? zone : x)) : [...current, zone]
    const currentSettings = db.deliverySettings || {}
    patch(() => ({ deliveryZones: updated }))
    await syncDeliveryConfigToSupabase(updated, currentSettings)
    notify(`تم حفظ نطاق: ${zone.name} بنجاح`)
  }

  const deleteDeliveryZone = async (id) => {
    if (!isAdmin) return
    const current = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    const updated = current.filter((x) => x.id !== id)
    const currentSettings = db.deliverySettings || {}
    patch(() => ({ deliveryZones: updated }))
    await syncDeliveryConfigToSupabase(updated, currentSettings)
    notify('تم حذف نطاق التوصيل بنجاح')
  }

  const saveDeliverySettings = async (newSettings) => {
    if (!isAdmin) return
    const updated = { ...(db.deliverySettings || {}), ...newSettings }
    const currentZones = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    patch(() => ({ deliverySettings: updated }))
    await syncDeliveryConfigToSupabase(currentZones, updated)
    notify('تم حفظ وتثبيت موقع الفرع وإعدادات التوصيل بنجاح')
  }

  const savePaymentSettings = async (newPaymentSettings) => {
    if (!isAdmin) return
    const updated = { ...DEFAULT_PAYMENT_SETTINGS, ...(db.paymentSettings || {}), ...newPaymentSettings }
    patch(() => ({ paymentSettings: updated }))
    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from('settings').upsert({
          id: 'payment_config',
          name: 'payment_config',
          tagline: JSON.stringify({ ...updated, updatedAt: Date.now() }),
        })
        if (error) console.error('Failed to sync payment config to Supabase:', error)
      } catch (e) {
        console.error('Exception syncing payment config to Supabase:', e)
      }
    }
  }

  const sendAdminNotification = async ({
    targetType = 'all',
    customerId = null,
    customerPhone = null,
    customerName = null,
    title,
    body,
    url = '/',
    sendWhatsApp = false,
  }) => {
    if (!isAdmin) return null
    const notifItem = {
      id: `notif-${Date.now()}-${generateSecureId(6)}`,
      targetType,
      customerId,
      customerPhone,
      customerName,
      title,
      body,
      url,
      createdAt: new Date().toISOString(),
    }

    // 1. حفظ في الذاكرة المحلية فوراً
    patch((d) => ({
      notifications: [notifItem, ...(d.notifications || [])].slice(0, 100),
    }))

    // 2. الحفظ السحابي في Supabase وبث الحدث اللحظي لجميع الأجهزة والعملاء
    try {
      if (isSupabaseConfigured) {
        const nextList = [notifItem, ...(db.notifications || [])].slice(0, 100)
        supabase
          .from('settings')
          .upsert({
            id: 'customer_notifications',
            name: 'سجل الإشعارات والتنبيهات',
            tagline: JSON.stringify(nextList),
          })
          .then(() => {})
          .catch((err) => console.error('Supabase customer notifications save error:', err))

        // إرسال عبر قنوات البث اللحظي لجميع المتصفحات المتصلة فوراً
        liveChannelRef.current?.send({
          type: 'broadcast',
          event: 'customer_notification',
          payload: notifItem,
        })
      }
    } catch (e) {
      console.warn('Realtime notification broadcast error:', e)
    }

    // إرسال تنبيه في النافذة الحالية للمرسل إذا كان العميل مسجلاً بنفس الحساب
    if (targetType === 'all' || (user && (user.id === customerId || user.phone === customerPhone))) {
      sendCustomerNotification({
        title,
        body,
        url,
      })
    }

    if (sendWhatsApp && customerPhone) {
      const cleanPhone = customerPhone.replace(/^0/, '966')
      const origin = typeof window !== 'undefined' ? window.location.origin : ''
      const link = url && url !== '/' ? `${origin}${url}` : origin
      const msg = [
        `أهلاً بك عميلنا العزيز ${customerName || ''} في مقهى كفاف`,
        `*${title}*`,
        body,
        link ?`${link}` : '',
      ].filter(Boolean).join('\n\n')
      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer')
    }

    notify(
      targetType === 'all'
        ?'تم إرسال الإشعار العام لجميع العملاء بنجاح'
        : `تم إرسال الإشعار الخاص للعميل (${customerName || customerPhone}) بنجاح`
    )

    return notifItem
  }

  const resetAll = () => {
    if (!isAdmin) return
    localStorage.removeItem(KEY)
    localStorage.removeItem('kifaf.db.v3')
    const fresh = seed()
    setDb(fresh)
  }

  const value = {
    db, user, isAdmin, cart, cartLines, cartCount, cartSubtotal, cartOpen, setCartOpen, toast,
    addToCart, setQty, signup, login, logout, resetPassword, updateCustomerPassword,
    loginWithGoogle, startSignupWithEmailOtp, verifySignupEmailOtp, requestEmailPasswordReset, confirmEmailPasswordReset,
    applyCoupon, placeOrder, whatsappLink,
    setOrderStatus, api, saveSettings, resetAll, notify,
    getProductAvailability, produceProductBatch, consumeIngredientsDirectly,
    saveDeliveryZones, saveDeliveryZone, deleteDeliveryZone, saveDeliverySettings, refreshDeliveryConfig,
    savePaymentSettings,
    sendAdminNotification,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const money = (n) => (
  <span className="money" dir="ltr">
    <span className="riyal-symbol" role="img" aria-label="ريال سعودي" />
    <bdi>{formatAmount(n)}</bdi>
  </span>
)
