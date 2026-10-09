/**
 * نظام نطاقات التوصيل الجغرافية والتسعير التلقائي (Geofencing & Delivery Zones)
 * مجاني 100% ويعتمد على خوارزميات حساب الإحداثيات المباشرة داخل المضلعات (Ray-Casting)
 */

export const DEFAULT_BRANCH_COORDS = {
  lat: 24.774265,
  lng: 46.638547,
  name: 'كفاف — فرع الرياض',
}

/**
 * نطاقات افتراضية مبدئية تغطي أحياء رئيسية شمال الرياض (يمكن للأدمن تعديلها أو حذفها ورسم نطاقات جديدة)
 */
export const DEFAULT_DELIVERY_ZONES = [
  {
    id: 'zone-near',
    name: 'النطاق القريب (حي النرجس والياسمين)',
    price: 10,
    color: '#1f8a4c', // أخضر
    polygon: [
      [24.815, 46.635],
      [24.815, 46.685],
      [24.765, 46.685],
      [24.765, 46.635],
    ],
  },
  {
    id: 'zone-mid',
    name: 'أحياء شمال الرياض (الملقا، الصحافة، العارض)',
    price: 15,
    color: '#b4720f', // ذهبي
    polygon: [
      [24.850, 46.590],
      [24.850, 46.720],
      [24.740, 46.720],
      [24.740, 46.590],
    ],
  },
  {
    id: 'zone-outer',
    name: 'النطاق الممتد (حطين، الغدير، الربيع)',
    price: 20,
    color: '#6e1f27', // عنابي الماركة
    polygon: [
      [24.880, 46.550],
      [24.880, 46.750],
      [24.710, 46.750],
      [24.710, 46.550],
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
  if (!point || !polygon || polygon.length < 3) return false
  const [lat, lng] = point
  let inside = false

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]

    const intersect =
      yi > lng !== yj > lng && lat < ((xj - xi) * (lng - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }

  return inside
}

/**
 * حساب المسافة المستقيمة بين نقطتين بالكيلومتر عبر معادلة Haversine (مجانية 100%)
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return 0
  const R = 6371 // نصف قطر الأرض بالكيلومتر
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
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
  if (!coords || !coords.lat || !coords.lng || !zones?.length) return null
  const point = [coords.lat, coords.lng]

  // ترتيب النطاقات تصاعدياً حسب السعر (الأقرب/الأرخص يحصل على الأولوية)
  const sorted = [...zones].sort((a, b) => (a.price || 0) - (b.price || 0))

  for (const zone of sorted) {
    if (isPointInPolygon(point, zone.polygon)) {
      return zone
    }
  }

  return null
}

/**
 * احتساب سعر التوصيل وحالة التغطية بناءً على موقع العميل
 */
export function evaluateDeliveryForLocation(coords, zones = [], settings = {}) {
  if (!coords || !coords.lat || !coords.lng) {
    return {
      isCovered: true,
      zone: null,
      fee: settings.defaultDeliveryFee ?? 10,
      reason: 'no_coords',
      message: 'حدد موقعك على الخريطة لاحتساب التوصيل الدقيق',
    }
  }

  const activeZones = zones && zones.length > 0 ? zones : DEFAULT_DELIVERY_ZONES
  const matched = findMatchingZone(coords, activeZones)

  const branchCoords = settings.branchCoords || DEFAULT_BRANCH_COORDS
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
      message: `موقعك داخل: ${matched.name} (المسافة: ~${distanceKm} كم)`,
    }
  }

  // إذا كان العميل خارج جميع النطاقات المرسومة
  const allowOutside = settings.allowOutsideDelivery ?? false
  const fallbackFee = settings.outsideDeliveryFee ?? 25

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
