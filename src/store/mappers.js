import { parseOrderNotes } from '../utils/orderNotes.js'
import { normalizeProductImages } from '../utils/imageUpload.js'
import { normalizeProductAddons } from '../utils/productHelpers.js'
import { sanitizeStoreWhatsapp } from '../utils/paymentMethods.js'

export function mapDbOrder(row) {
  if (!row) return null

  const {
    mapLink: parsedMapLink,
    deliveryLocation: parsedLocation,
    address,
    deliveryZone: parsedZone,
    note: cleanNote,
  } = parseOrderNotes(row.notes || '')

  const hasAuthCoords =
    row.delivery_lat != null &&
    row.delivery_lng != null &&
    Number.isFinite(Number(row.delivery_lat)) &&
    Number.isFinite(Number(row.delivery_lng))

  const deliveryLocation = hasAuthCoords
    ? { lat: Number(row.delivery_lat), lng: Number(row.delivery_lng) }
    : parsedLocation

  const mapLink = hasAuthCoords
    ? `https://maps.google.com/?q=${Number(row.delivery_lat)},${Number(row.delivery_lng)}`
    : parsedMapLink

  const deliveryZone = row.delivery_zone_name
    ? { name: String(row.delivery_zone_name) }
    : parsedZone

  return {
    id: String(row.id),
    no: row.order_number || (1000 + (typeof row.id === 'string' ? parseInt(row.id.replace(/\D/g, '').slice(-3) || '1', 10) : 1)),
    customerId: row.customer_id || null,
    name: row.customer_name || 'عميل كفاف',
    phone: row.customer_phone || '',
    type: row.order_type || 'pickup',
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
    pointsCredited: Boolean(row.points_credited),
    paymentMethod: row.payment_method || 'whatsapp_pay',
    paymentStatus: row.payment_status || 'unpaid',
    note: cleanNote,
    address,
    deliveryLocation,
    deliveryZone,
    mapLink,
    scheduledFor: row.scheduled_for || null,
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  }
}

export function mapDbCustomer(row) {
  if (!row) return null
  return {
    id: String(row.id),
    userId: row.user_id || null,
    name: row.name || 'عميل',
    phone: row.phone || '',
    email: row.email || '',
    pass: row.password_hash || '',
    points: Number(row.points) || 0,
    role: row.role === 'admin' ? 'admin' : 'customer',
    needsPasswordChange: Boolean(row.needs_password_change),
    welcomeBonusClaimed: Boolean(row.welcome_bonus_claimed),
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  }
}

export function mapDbProduct(row) {
  if (!row) return null
  const { images, img } = normalizeProductImages({
    images: Array.isArray(row.images) ? row.images : [],
    img: row.image || '',
  })
  return {
    id: String(row.id),
    name: row.name,
    desc: row.description || '',
    price: Number(row.price) || 0,
    discountType: row.discount_type === 'percent' || row.discount_type === 'fixed' ? row.discount_type : 'none',
    discountValue: Math.max(0, Number(row.discount_value) || 0),
    cat: row.category || 'iced',
    img,
    images,
    stock: Number(row.stock) || 0,
    minStock: Number(row.min_stock) || 0,
    active: row.active !== false,
    recipeId: row.recipe_id ? String(row.recipe_id) : '',
    recipe: Array.isArray(row.recipe) ? row.recipe : [],
    addons: normalizeProductAddons(row.addons),
    leadTimeHours: Math.max(0, Number(row.lead_time_hours) || 0),
  }
}

export function mapDbRecipe(row) {
  if (!row) return null
  return {
    id: String(row.id),
    name: row.name || '',
    size: row.size || '',
    notes: row.notes || '',
    items: Array.isArray(row.items) ? row.items : [],
  }
}

export function mapDbIngredient(row) {
  if (!row) return null
  return {
    id: String(row.id),
    name: row.name,
    unit: row.unit,
    stock: Number(row.stock) || 0,
    minStock: Number(row.min_stock) || 0,
    costPerUnit: Number(row.cost_per_unit) || 0,
    packagePrice: Number(row.package_price) || 0,
    packageSize: Number(row.package_size) || 0,
  }
}

export function mapDbPreparation(row) {
  if (!row) return null
  return {
    id: String(row.id),
    name: row.name,
    yieldAmount: Number(row.yield_amount) || 0,
    yieldUnit: row.yield_unit || 'جرام',
    stock: Number(row.stock) || 0,
    minStock: Number(row.min_stock) || 0,
    items: Array.isArray(row.items) ? row.items : [],
  }
}

export function mapDbCoupon(row) {
  if (!row) return null
  return {
    id: String(row.id),
    code: row.code,
    type: row.type || 'percent',
    value: Number(row.value) || 0,
    minOrder: Number(row.min_order) || 0,
    active: row.active !== false,
    uses: Number(row.uses) || 0,
    maxUses: row.max_uses != null ? Number(row.max_uses) : null,
    expiresAt: row.expires_at || null,
    onePerCustomer: Boolean(row.one_per_customer),
  }
}

export function mapDbSettings(row) {
  if (!row) return null
  return {
    name: row.name || 'كفاف',
    whatsapp: sanitizeStoreWhatsapp(row.whatsapp),
    address: row.address || '',
    email: row.email || '',
    tiktok: row.tiktok || '',
    licenseNo: row.license_no || '',
    taxNote: row.tax_note || '',
    pointsPerRiyal: Number(row.points_per_riyal) || 1,
    welcomePoints: row.welcome_points != null ? Math.max(0, Math.round(Number(row.welcome_points) || 0)) : 20,
    redeemPoints: Number(row.redeem_points) || 100,
    redeemValue: Number(row.redeem_value) || 10,
    checkoutMode: row.checkout_mode === 'gateway' ? 'gateway' : 'direct',
    hours: row.hours || 'يومياً من 7 صباحاً حتى 1 بعد منتصف الليل',
  }
}
