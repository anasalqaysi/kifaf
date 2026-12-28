import { DEFAULT_DELIVERY_ZONES, DEFAULT_BRANCH_COORDS } from '../utils/deliveryZones.js'
import { DEFAULT_PAYMENT_SETTINGS } from '../utils/paymentMethods.js'

export const ADMIN_PHONES = []
export const DB_STORAGE_KEY = 'kifaf.db.v5'

export const seed = () => ({
  settings: {
    name: 'كفاف',
    whatsapp: '966559457945',
    pointsPerRiyal: 1,
    redeemPoints: 100,
    redeemValue: 10,
    address: 'جازان - حي الشاطئ',
    hours: 'يومياً من 7 صباحاً حتى 1 بعد منتصف الليل',
  },
  categories: [
    { id: 'iced', name: 'المشروبات' },
  ],
  ingredients: [],
  preparations: [],
  recipes: [],
  products: [],
  productAvailability: {},
  customers: [],
  orders: [],
  coupons: [],
  offers: [],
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

export const loadDb = () => {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      const s = seed()

      let orders = Array.isArray(parsed.orders) ? parsed.orders : []
      let customers = Array.isArray(parsed.customers) ? parsed.customers : []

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
        ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients : [],
        preparations: Array.isArray(parsed.preparations) ? parsed.preparations : [],
        recipes: Array.isArray(parsed.recipes) ? parsed.recipes : [],
        products: Array.isArray(parsed.products) ? parsed.products : [],
        coupons: Array.isArray(parsed.coupons) ? parsed.coupons : [],
        offers: Array.isArray(parsed.offers) ? parsed.offers : [],
        categories: Array.isArray(parsed.categories) && parsed.categories.length > 0 ? parsed.categories : s.categories,
        deliveryZones: Array.isArray(parsed.deliveryZones) ? parsed.deliveryZones : s.deliveryZones,
        deliverySettings: parsed.deliverySettings ? { ...s.deliverySettings, ...parsed.deliverySettings } : s.deliverySettings,
        paymentSettings: parsed.paymentSettings ? { ...s.paymentSettings, ...parsed.paymentSettings } : s.paymentSettings,
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      }
    }
  } catch { /* ignore */ }
  return seed()
}
