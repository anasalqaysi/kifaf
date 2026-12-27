/**
 * نظام نطاقات التوصيل الجغرافية والتسعير التلقائي (Geofencing & Delivery Zones)
 * مجاني 100% ويعتمد على خوارزميات حساب الإحداثيات المباشرة داخل المضلعات (Ray-Casting)
 */

export const DEFAULT_BRANCH_COORDS = {
  lat: 16.9555,
  lng: 42.5445,
  name: 'كِفاف — جازان',
}

export function formatPickupLocationName(name) {
  const cleaned = String(name || '')
    .replace(/\bفرع\s+/g, '')
    .replace(/(^|\s)فرع(\s|$)/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return cleaned || DEFAULT_BRANCH_COORDS.name
}

/**
 * نطاقات افتراضية مبدئية تغطي أحياء جازان (الكورنيش، الجامعة، الشاطئ، المرجان، السويس)
 */
export const DEFAULT_DELIVERY_ZONES = [
  {
    id: 'zone-jazan-near',
    name: 'النطاق القريب (الكورنيش، الشاطئ، جامعة جازان)',
    price: 10,
    color: '#1f8a4c', // أخضر
    polygon: [
      [16.935, 42.520],
      [16.935, 42.570],
      [16.980, 42.570],
      [16.980, 42.520],
    ],
  },
  {
    id: 'zone-jazan-mid',
    name: 'أحياء جازان (المرجان، السويس، الروضة، الصفا)',
    price: 15,
    color: '#b4720f', // ذهبي
    polygon: [
      [16.905, 42.500],
      [16.905, 42.595],
      [17.000, 42.595],
      [17.000, 42.500],
    ],
  },
  {
    id: 'zone-jazan-outer',
    name: 'نطاق جازان وضواحيها',
    price: 20,
    color: '#6e1f27', // عنابي الماركة
    polygon: [
      [16.860, 42.470],
      [16.860, 42.630],
      [17.040, 42.630],
      [17.040, 42.470],
    ],
  },
]

/**
 * خوارزمية فحص وقوع النقطة داخل المضلع (Ray-Casting Algorithm)
 * @param {[number, number]} point [lat, lng]
 * @param {Array<[number, number]>} polygon مصفوفة نقاط [lat, lng]
 * @returns {boolean}
 */
export function isPointInPolygon(point, polygon) {
  if (!point || !polygon || !Array.isArray(polygon) || polygon.length < 3) return false
  const pLat = Array.isArray(point) ? point[0] : (point.lat ?? point[0])
  const pLng = Array.isArray(point) ? point[1] : (point.lng ?? point[1])
  if (pLat == null || pLng == null || isNaN(pLat) || isNaN(pLng)) return false

  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const ptI = polygon[i]
    const ptJ = polygon[j]
    if (!ptI || !ptJ) continue

    const xi = Array.isArray(ptI) ? ptI[0] : (ptI.lat ?? ptI[0])
    const yi = Array.isArray(ptI) ? ptI[1] : (ptI.lng ?? ptI[1])
    const xj = Array.isArray(ptJ) ? ptJ[0] : (ptJ.lat ?? ptJ[0])
    const yj = Array.isArray(ptJ) ? ptJ[1] : (ptJ.lng ?? ptJ[1])

    if (xi == null || yi == null || xj == null || yj == null) continue

    const intersect =
      yi > pLng !== yj > pLng && pLat < ((xj - xi) * (pLng - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }

  return inside
}

/**
 * حساب المسافة المستقيمة بين نقطتين بالكيلومتر عبر معادلة Haversine (مجانية 100%)
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return 0
  const nLat1 = Number(lat1)
  const nLon1 = Number(lon1)
  const nLat2 = Number(lat2)
  const nLon2 = Number(lon2)
  if (isNaN(nLat1) || isNaN(nLon1) || isNaN(nLat2) || isNaN(nLon2)) return 0

  const R = 6371 // نصف قطر الأرض بالكيلومتر
  const dLat = ((nLat2 - nLat1) * Math.PI) / 180
  const dLon = ((nLon2 - nLon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((nLat1 * Math.PI) / 180) *
      Math.cos((nLat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c * 10) / 10
}

/**
 * العثور على النطاق المناسب لإحداثيات العميل
 * يتم فحص النطاقات الأقل سعراً أولاً لضمان أفضل سعر للعميل
 */
export function findMatchingZone(coords, zones = []) {
  if (!coords || !coords.lat || !coords.lng || !Array.isArray(zones) || !zones.length) return null
  const point = [coords.lat, coords.lng]

  // ترتيب النطاقات تصاعدياً حسب السعر (الأقرب/الأرخص يحصل على الأولوية)
  const sorted = [...zones].sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0))

  for (const zone of sorted) {
    if (zone && zone.polygon && isPointInPolygon(point, zone.polygon)) {
      return zone
    }
  }

  return null
}

/**
 * احتساب سعر التوصيل وحالة التغطية بناءً على موقع العميل
 */
export function evaluateDeliveryForLocation(coords, zones = [], settings = {}) {
  if (!coords || coords.lat == null || coords.lng == null) {
    return {
      isCovered: false,
      zone: null,
      fee: null,
      reason: 'no_coords',
      message: 'حدد موقعك على الخريطة لمعرفة إمكانية وسعر التوصيل',
    }
  }

  // إذا تم تمرير مصفوفة نطاقات (حتى لو فارغة بعد حذف الأدمن لها)، نعتمدها ولا نعيد فرض النطاقات القديمة المحذوفة
  const activeZones = Array.isArray(zones) ? zones : DEFAULT_DELIVERY_ZONES
  const matched = findMatchingZone(coords, activeZones)

  const branchCoords = settings?.branchCoords?.lat && settings?.branchCoords?.lng
    ? settings.branchCoords
    : DEFAULT_BRANCH_COORDS

  const distanceKm = calculateDistanceKm(
    branchCoords.lat,
    branchCoords.lng,
    coords.lat,
    coords.lng
  )

  if (matched) {
    return {
      isCovered: true,
      zone: matched,
      fee: Number(matched.price),
      distanceKm,
      reason: 'in_zone',
      message: `تم تحديد موقعك بنجاح (المسافة: ~${distanceKm} كم)`,
    }
  }

  // إذا كان العميل خارج جميع النطاقات المرسومة
  const allowOutside = settings?.allowOutsideDelivery ?? false
  const fallbackFee = settings?.outsideDeliveryFee ?? 25

  if (allowOutside) {
    return {
      isCovered: true,
      zone: null,
      fee: Number(fallbackFee),
      distanceKm,
      reason: 'outside_allowed',
      message: `خارج النطاقات المباشرة — يتوفر توصيل خاص (المسافة: ~${distanceKm} كم)`,
    }
  }

  return {
    isCovered: false,
    zone: null,
    fee: null,
    distanceKm,
    reason: 'outside_unsupported',
    message: `نعتذر، موقعك المحدد (~${distanceKm} كم) خارج نطاقات التوصيل المدعومة حالياً`,
  }
}
