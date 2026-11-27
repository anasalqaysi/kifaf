import { DEFAULT_DELIVERY_ZONES, DEFAULT_BRANCH_COORDS } from '../utils/deliveryZones.js'
import { DEFAULT_PAYMENT_SETTINGS } from '../utils/paymentMethods.js'

export const ADMIN_PHONES = ['0502039414', '0552346179']
export const DB_STORAGE_KEY = 'kifaf.db.v5'

export const seed = () => ({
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

export const loadDb = () => {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY)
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
