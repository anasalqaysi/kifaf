import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { calculateOrderTotal, formatAmount } from './pricing.js'
import {
  calculateRecipeConsumption,
  getMaxServings,
  deductRecipeFromIngredients,
  deductOrderIngredients,
} from './inventory.js'

import { playOrderChime, unlockAudio } from './audio.js'
import { supabase, isSupabaseConfigured } from './supabase.js'
import {
  sendCustomerNotification,
  getOrderStatusNotification,
} from './notifications.js'
import { DEFAULT_DELIVERY_ZONES, DEFAULT_BRANCH_COORDS } from './deliveryZones.js'
import { persistOrder, requireQuery } from './orderPersistence.js'
export { playOrderChime, unlockAudio }

/**
 * طبقة البيانات: تدعم إدارة المنتجات والمواد الخام ووصفات التحضير ونسب الاستهلاك
 * مع ربط سحابي فوري ومباشر بـ Supabase (قاعدة بيانات PostgreSQL + Realtime)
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
  deliveryZones: DEFAULT_DELIVERY_ZONES,
  deliverySettings: {
    branchCoords: DEFAULT_BRANCH_COORDS,
    defaultDeliveryFee: 10,
    allowOutsideDelivery: false,
    outsideDeliveryFee: 25,
  },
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
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      }
    }
  } catch { /* ignore */ }
  return seed()
}

// دالات تحويل البيانات بين Supabase ونموذج التطبيق
function mapDbOrder(row) {
  if (!row) return null

  const notesText = row.notes || ''
  const mapMatch = notesText.match(/https:\/\/(?:maps\.google\.com|www\.google\.com\/maps)[^\s]+/i)
  const mapLink = mapMatch ? mapMatch[0] : null

  let deliveryLocation = null
  if (mapLink) {
    const coordsMatch = mapLink.match(/[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)/)
    if (coordsMatch) {
      deliveryLocation = { lat: Number(coordsMatch[1]), lng: Number(coordsMatch[2]) }
    }
  }

  const addressMatch = notesText.match(/📍\s*العنوان:\s*([^\n]+)/)
  const address = addressMatch ? addressMatch[1].trim() : ''

  const zoneMatch = notesText.match(/🏷️\s*النطاق:\s*([^\n]+)/)
  const deliveryZone = zoneMatch ? { name: zoneMatch[1].trim() } : null

  // تنظيف ملاحظة العميل الأصلية للباريستا
  const cleanNote = notesText
    .replace(/📍\s*العنوان:[^\n]*\n?/g, '')
    .replace(/🏷️\s*النطاق:[^\n]*\n?/g, '')
    .replace(/🗺️\s*قوقل ماب:[^\n]*\n?/g, '')
    .trim()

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
  return {
    id: String(row.id),
    name: row.name || 'عميل',
    phone: row.phone || '',
    pass: row.password_hash || '',
    points: Number(row.points) || 0,
    role: row.role || 'customer',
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

function mapDbReservation(row) {
  return {
    id: String(row.id), name: row.name, phone: row.phone,
    date: row.res_date, time: row.res_time, guests: Number(row.guests) || 2,
    notes: row.notes || '', status: row.status || 'بانتظار التأكيد',
    createdAt: new Date(row.created_at).getTime(),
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

export function normalizeDigits(str) {
  if (!str) return ''
  return String(str)
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .trim()
}

export function isValidSaudiPhone(phone) {
  if (!phone) return false
  const clean = normalizeDigits(phone).replace(/[\s\-+]/g, '')
  if (clean.toLowerCase() === 'admin') return true
  return /^05[0-9]{8}$/.test(clean) || /^9665[0-9]{8}$/.test(clean) || /^5[0-9]{8}$/.test(clean)
}

export function formatSaudiPhone(phone) {
  if (!phone) return ''
  let clean = normalizeDigits(phone).replace(/[\s\-+]/g, '')
  if (clean.toLowerCase() === 'admin') return '0500000000'
  if (clean.startsWith('9665')) clean = '0' + clean.slice(3)
  if (clean.startsWith('5') && clean.length === 9) clean = '0' + clean
  return clean
}

export const STATUSES = ['جديد', 'قيد التحضير', 'جاهز للاستلام', 'خرج للتوصيل', 'مكتمل', 'ملغي']
export const RES_STATUSES = ['بانتظار التأكيد', 'مؤكد', 'ملغي']

// تشغيل استعلامات Supabase بأمان تام وتجنب خطأ ".catch is not a function" الخاص بـ PostgrestBuilder
export function safeSb(promiseLike) {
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

  const notify = useCallback((msg) => {
    setToast({ msg, id: uid() })
    setTimeout(() => setToast(null), 2800)
  }, [])

  const user = db.customers.find((c) => c.id === sessionId) || null
  const isAdmin = user?.role === 'admin'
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
        const [ordersRes, prodsRes, ingsRes, custsRes, couponsRes, settingsRes, reservationsRes] = await Promise.all([
          supabase.from('orders').select('*').order('created_at', { ascending: false }),
          supabase.from('products').select('*'),
          supabase.from('ingredients').select('*'),
          supabase.from('customers').select('*'),
          supabase.from('coupons').select('*'),
          supabase.from('settings').select('*'),
          supabase.from('reservations').select('*').order('created_at', { ascending: false }),
        ])

        if (!isMounted) return

        setDb((prev) => {
          const next = { ...prev }

          if (reservationsRes.data && !reservationsRes.error) {
            next.reservations = reservationsRes.data.map(mapDbReservation)
          }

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
          if (custsRes.data && custsRes.data.length > 0 && !custsRes.error) {
            const dbCusts = custsRes.data.map(mapDbCustomer)
            // دمج العملاء مع ضمان وجود حساب المدير دائماً
            const merged = [...dbCusts]
            prev.customers.forEach((pc) => {
              if (!merged.some((m) => m.id === pc.id || m.phone === pc.phone)) {
                merged.push(pc)
              }
            })
            next.customers = merged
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
            try { playOrderChime() } catch {}
            notify(`🔔 طلب جديد #${newOrder.no} من ${newOrder.name}`)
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reservations' }, (payload) => {
        if (!isMounted) return
        setDb((prev) => {
          if (payload.eventType === 'DELETE') {
            return { ...prev, reservations: prev.reservations.filter((r) => r.id !== String(payload.old.id)) }
          }
          const reservation = mapDbReservation(payload.new)
          return {
            ...prev,
            reservations: [reservation, ...prev.reservations.filter((r) => r.id !== reservation.id)]
              .sort((a, b) => b.createdAt - a.createdAt),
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
                try { playOrderChime() } catch {}
                notify(`🔔 وصل طلب جديد!`)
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
  const loginAttemptsRef = useRef({})

  const signup = ({ name, phone, pass }) => {
    const cleanPhone = formatSaudiPhone(phone)
    if (!isValidSaudiPhone(cleanPhone)) return 'يرجى إدخال رقم جوال سعودي صحيح يبدأ بـ 05 (10 أرقام)'
    if (db.customers.some((c) => c.phone === cleanPhone)) return 'رقم الجوال مسجّل مسبقاً، يمكنك تسجيل الدخول به'
    if (!name || !name.trim()) return 'يرجى إدخال الاسم'
    if (!pass || String(pass).length < 4) return 'كلمة المرور يجب ألا تقل عن 4 خانات'

    const c = {
      id: uid(),
      name: name.trim(),
      phone: cleanPhone,
      pass: String(pass),
      points: 20,
      role: 'customer',
      createdAt: Date.now(),
      needsPasswordChange: false,
    }

    patch((d) => ({ customers: [...d.customers, c] }))
    setSessionId(c.id)
    try { sessionStorage.setItem('kifaf.session', c.id) } catch {}
    notify('مرحباً بك! حصلت على 20 نقطة ترحيبية')

    // حفظ العميل في Supabase
    if (isSupabaseConfigured && supabase) {
      safeSb(supabase.from('customers').upsert({
        id: c.id,
        name: c.name,
        phone: c.phone,
        password_hash: c.pass,
        points: c.points,
        role: c.role,
        needs_password_change: false,
      }))
    }

    return null
  }

  const login = ({ phone, pass }) => {
    const cleanPhone = formatSaudiPhone(phone)
    const normalizedPass = normalizeDigits(pass).trim()
    const rawPass = String(pass || '').trim()
    const now = Date.now()

    // استثناء فوري لحساب المدير: لا يُحظر أبداً
    const isAdminAttempt =
      (cleanPhone === '0500000000' || String(phone).toLowerCase().trim() === 'admin') &&
      (rawPass === 'admin123' || normalizedPass === 'admin123')

    const attempt = loginAttemptsRef.current[cleanPhone] || { count: 0, lockedUntil: 0 }

    if (!isAdminAttempt && attempt.lockedUntil > now) {
      const remainingSecs = Math.ceil((attempt.lockedUntil - now) / 1000)
      return `تم إيقاف محاولات الدخول لهذا الرقم مؤقتاً لحماية الحساب من التخمين. يرجى الانتظار ${remainingSecs} ثانية.`
    }

    let c = db.customers.find((x) => {
      const pMatch = x.phone === cleanPhone || (cleanPhone === '0500000000' && (x.id === 'admin' || x.role === 'admin'))
      const passMatch = String(x.pass).trim() === rawPass || normalizeDigits(x.pass).trim() === normalizedPass
      return pMatch && passMatch
    })

    // لو كان المدير ولم يجده لسبب ما في db.customers، ننشئه ونمنحه الدخول فوراً
    if (!c && isAdminAttempt) {
      c = { id: 'admin', name: 'مدير المقهى', phone: '0500000000', pass: 'admin123', points: 0, role: 'admin' }
      patch((d) => ({
        customers: d.customers.some((x) => x.id === 'admin') ? d.customers : [...d.customers, c],
      }))
    }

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
    try {
      const cust = db.customers.find((c) => c.id === customerId)
      if (!cust) return 'المستخدم غير موجود'
      const curP = String(currentPass || '').trim()
      const newP = String(newPass || '').trim()
      const custP = String(cust.pass || '').trim()

      if (!isForced && (!curP || custP !== curP)) {
        return 'كلمة المرور الحالية غير صحيحة'
      }
      if (!newP || newP.length < 4) {
        return 'كلمة المرور الجديدة يجب ألا تقل عن 4 خانات'
      }
      if (!isForced && custP === newP) {
        return 'كلمة المرور الجديدة يجب أن تكون مختلفة عن الحالية'
      }
      patch((d) => ({
        customers: d.customers.map((c) =>
          c.id === customerId ? { ...c, pass: newP, needsPasswordChange: false } : c
        ),
      }))

      if (isSupabaseConfigured && supabase) {
        safeSb(supabase.from('customers').update({
          password_hash: newP,
          needs_password_change: false,
        }).eq('id', customerId))
      }

      notify('تم تحديث كلمة المرور وحفظها بحسابك بنجاح ✓')
      return null
    } catch (err) {
      console.error('[updateCustomerPassword error]', err)
      return 'حدث خطأ أثناء حفظ كلمة المرور'
    }
  }

  const resetPassword = ({ phone, pass }) => {
    try {
      const cleanPhone = formatSaudiPhone(phone)
      const custIndex = db.customers.findIndex((x) => x.phone === cleanPhone)
      if (custIndex === -1) return 'رقم الجوال غير مسجل لدينا'
      const p = String(pass || '').trim()
      if (!p || p.length < 4) return 'كلمة المرور يجب ألا تقل عن 4 خانات'

      patch((d) => ({
        customers: d.customers.map((c, i) => i === custIndex ? { ...c, pass: p, needsPasswordChange: true } : c),
      }))

      if (isSupabaseConfigured && supabase) {
        safeSb(supabase.from('customers').update({
          password_hash: p,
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
    couponDiscount,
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
    const { pointsDiscount, pointsUsed, deliveryFee, total } = calculateOrderTotal({
      subtotal: cartSubtotal,
      type,
      deliveryFee: customDeliveryFee,
      couponDiscount,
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
      discount: couponDiscount,
      pointsDiscount,
      pointsUsed,
      deliveryFee,
      coupon: coupon?.code || null,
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
            order, customer: user, ingredients: changedIngredients, products: changedProducts, coupon,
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
        coupons: d.coupons.map((c) => (coupon && c.id === coupon.id ? { ...c, uses: coupon.uses + 1 } : c)),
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
      o.type === 'delivery' && o.deliveryZone?.name ? `نطاق التوصيل: ${o.deliveryZone.name}` : null,
      o.type === 'delivery' && o.address ? `العنوان: ${o.address}` : null,
      o.type === 'delivery' && o.mapLink ? `📍 الموقع على الخريطة: ${o.mapLink}` : null,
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
      if (status === 'ملغي' && o.status !== 'ملغي' && o.customerId && (o.pointsEarned || 0) > 0) {
        customers = customers.map((c) => (c.id === o.customerId ? { ...c, points: Math.max(0, c.points - o.pointsEarned) } : c))
      }
      if (o.status === 'ملغي' && status !== 'ملغي' && o.customerId && (o.pointsEarned || 0) > 0) {
        customers = customers.map((c) => (c.id === o.customerId ? { ...c, points: c.points + o.pointsEarned } : c))
      }
      return { orders: d.orders.map((x) => (x.id === id ? { ...x, status } : x)), customers }
    })

    setTimeout(() => {
      if (pendingStatusUpdatesRef.current[id] === pending) delete pendingStatusUpdatesRef.current[id]
    }, 4000)
    return true
  }

  const addReservation = (r) => {
    const res = { ...r, id: uid(), status: 'بانتظار التأكيد', createdAt: Date.now() }
    patch((d) => ({ reservations: [res, ...d.reservations] }))
    if (isSupabaseConfigured && supabase) {
      safeSb(supabase.from('reservations').insert({
        id: res.id,
        name: res.name,
        phone: res.phone,
        res_date: res.date,
        res_time: res.time,
        guests: res.guests || 2,
        notes: res.notes || '',
        status: res.status,
      }))
    }
    return res
  }

  // ---------- Generic CRUD for admin ----------
  const crud = (key) => ({
    save: (item) => {
      // Generate once so local and cloud records always share the same ID.
      item = { ...item, id: item.id || uid() }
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
        } else if (key === 'reservations') {
          safeSb(supabase.from('reservations').upsert({
            id: item.id,
            name: item.name,
            phone: item.phone,
            res_date: item.date,
            res_time: item.time,
            guests: Number(item.guests) || 2,
            notes: item.notes || '',
            status: item.status,
          }))
        }
      }
    },
    remove: (id) => {
      patch((d) => ({ [key]: d[key].filter((x) => x.id !== id) }))
      if (isSupabaseConfigured && ['products', 'ingredients', 'coupons', 'customers', 'reservations'].includes(key)) {
        safeSb(supabase.from(key).delete().eq('id', id))
      }
    },
    adjustStock: (id, delta) => {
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
    reservations: crud('reservations'),
  }

  const saveSettings = async (s) => {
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
    const currentSettings = db.deliverySettings || {}
    patch(() => ({ deliveryZones: zones }))
    await syncDeliveryConfigToSupabase(zones, currentSettings)
    notify('تم حفظ نطاقات التوصيل وتحديث الأسعار بنجاح 🗺️')
  }

  const saveDeliveryZone = async (zone) => {
    const current = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    const idx = current.findIndex((x) => x.id === zone.id)
    const updated = idx >= 0 ? current.map((x) => (x.id === zone.id ? zone : x)) : [...current, zone]
    const currentSettings = db.deliverySettings || {}
    patch(() => ({ deliveryZones: updated }))
    await syncDeliveryConfigToSupabase(updated, currentSettings)
    notify(`تم حفظ نطاق: ${zone.name} بنجاح 📍`)
  }

  const deleteDeliveryZone = async (id) => {
    const current = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    const updated = current.filter((x) => x.id !== id)
    const currentSettings = db.deliverySettings || {}
    patch(() => ({ deliveryZones: updated }))
    await syncDeliveryConfigToSupabase(updated, currentSettings)
    notify('تم حذف نطاق التوصيل بنجاح')
  }

  const saveDeliverySettings = async (newSettings) => {
    const updated = { ...(db.deliverySettings || {}), ...newSettings }
    const currentZones = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    patch(() => ({ deliverySettings: updated }))
    await syncDeliveryConfigToSupabase(currentZones, updated)
    notify('تم حفظ وتثبيت موقع الفرع وإعدادات التوصيل بنجاح ☕📍')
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
    const notifItem = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
        `أهلاً بك عميلنا العزيز ${customerName || ''} في مقهى كفاف ☕`,
        `*${title}*`,
        body,
        link ? `🔗 ${link}` : '',
      ].filter(Boolean).join('\n\n')
      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank')
    }

    notify(
      targetType === 'all'
        ? 'تم إرسال الإشعار العام لجميع العملاء بنجاح 📢'
        : `تم إرسال الإشعار الخاص للعميل (${customerName || customerPhone}) بنجاح 🔔`
    )

    return notifItem
  }

  const resetAll = () => {
    localStorage.removeItem(KEY)
    localStorage.removeItem('kifaf.db.v3')
    const fresh = seed()
    setDb(fresh)
  }

  const value = {
    db, user, isAdmin, cart, cartLines, cartCount, cartSubtotal, cartOpen, setCartOpen, toast,
    addToCart, setQty, signup, login, logout, resetPassword, updateCustomerPassword, applyCoupon, placeOrder, whatsappLink, reservationLink,
    setOrderStatus, addReservation, api, saveSettings, resetAll, notify,
    getProductAvailability, produceProductBatch, consumeIngredientsDirectly,
    saveDeliveryZones, saveDeliveryZone, deleteDeliveryZone, saveDeliverySettings, refreshDeliveryConfig,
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
