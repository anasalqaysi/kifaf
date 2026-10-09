import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import {
  DEFAULT_BRANCH_COORDS,
  DEFAULT_DELIVERY_ZONES,
  evaluateDeliveryForLocation,
  calculateDistanceKm,
} from './deliveryZones.js'

// أيقونات Leaflet مخصصة وجذابة بدون الاعتماد على صور خارجية قد تتعثر
const createCustomIcon = (emoji, bg = '#6e1f27') =>
  L.divIcon({
    className: 'custom-map-div-icon',
    html: `
      <div style="
        background: ${bg};
        color: #eadbc8;
        width: 38px;
        height: 38px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 18px;
        box-shadow: 0 4px 14px rgba(0,0,0,0.35);
        border: 2.5px solid #ffffff;
        cursor: pointer;
        transition: transform 0.2s;
      ">${emoji}</div>
    `,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
    popupAnchor: [0, -20],
  })

const branchIcon = createCustomIcon('☕', '#6e1f27')
const customerIcon = createCustomIcon('📍', '#b4352a')
const drawVertexIcon = createCustomIcon('●', '#1f8a4c')

/**
 * خريطة تفاعلية مجانية 100% مبنية على Leaflet و OpenStreetMap
 * تدعم:
 * 1. وضع العميل (picker): لتحديد موقع المنزل/العمل ومعرفة النطاق وسعر التوصيل لحظياً.
 * 2. وضع الإدارة (admin): لرسم المربعات والمضلعات وتحديد أسعارها وإدارتها.
 */
export function DeliveryMap({
  mode = 'picker', // 'picker' | 'admin'
  zones = DEFAULT_DELIVERY_ZONES,
  branchCoords = DEFAULT_BRANCH_COORDS,
  initialLocation = null,
  onLocationChange = () => {},
  onSaveZone = () => {},
  onDeleteZone = () => {},
  deliverySettings = {},
  height = 360,
}) {
  const mapContainerRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const customerMarkerRef = useRef(null)
  const zoneLayersRef = useRef([])
  const drawLayerRef = useRef(null)

  const [customerLocation, setCustomerLocation] = useState(initialLocation)
  const [deliveryEvaluation, setDeliveryEvaluation] = useState(() =>
    evaluateDeliveryForLocation(initialLocation, zones, deliverySettings)
  )
  const [locating, setLocating] = useState(false)

  // حالة الرسم في وضع الأدمن
  const [isDrawing, setIsDrawing] = useState(false)
  const [drawPoints, setDrawPoints] = useState([])
  const [newZoneModalOpen, setNewZoneModalOpen] = useState(false)
  const [newZoneName, setNewZoneName] = useState('')
  const [newZonePrice, setNewZonePrice] = useState(12)
  const [newZoneColor, setNewZoneColor] = useState('#1f8a4c')
  const [selectedZone, setSelectedZone] = useState(null)

  // 1. تهيئة خريطة Leaflet
  useEffect(() => {
    if (!mapContainerRef.current) return

    const initialLat = customerLocation?.lat || branchCoords.lat
    const initialLng = customerLocation?.lng || branchCoords.lng

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: false,
    })
    mapInstanceRef.current = map

    // بلاطات خرائط OpenStreetMap المجانية 100%
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors',
    }).addTo(map)

    // علامة فرع المقهى ☕
    const branchMarker = L.marker([branchCoords.lat, branchCoords.lng], {
      icon: branchIcon,
      zIndexOffset: 1000,
    }).addTo(map)
    branchMarker.bindPopup(`<strong>${branchCoords.name || 'فرع كفاف'}</strong><br/>نقطة انطلاق التوصيل`)

    // طبقة نقاط الرسم للأدمن
    drawLayerRef.current = L.layerGroup().addTo(map)

    return () => {
      map.remove()
      mapInstanceRef.current = null
    }
  }, []) // eslint-disable-line

  // 2. رسم نطاقات التوصيل (Polygons) على الخريطة وتحديثها
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map) return

    // إزالة الطبقات السابقة
    zoneLayersRef.current.forEach((l) => map.removeLayer(l))
    zoneLayersRef.current = []

    zones.forEach((z) => {
      if (!z.polygon || z.polygon.length < 3) return
      const poly = L.polygon(z.polygon, {
        color: z.color || '#6e1f27',
        fillColor: z.color || '#6e1f27',
        fillOpacity: 0.22,
        weight: 2.5,
      }).addTo(map)

      poly.bindTooltip(`<strong>${z.name}</strong><br/>سعر التوصيل: ${z.price} ريال`, {
        direction: 'center',
        className: 'zone-tooltip-badge',
      })

      if (mode === 'admin') {
        poly.on('click', () => {
          setSelectedZone(z)
        })
      }

      zoneLayersRef.current.push(poly)
    })
  }, [zones, mode])

  // 3. تحديث موضع علامة العميل (Customer Marker)
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map) return

    if (customerLocation?.lat && customerLocation?.lng) {
      if (!customerMarkerRef.current) {
        const marker = L.marker([customerLocation.lat, customerLocation.lng], {
          icon: customerIcon,
          draggable: mode === 'picker',
          zIndexOffset: 2000,
        }).addTo(map)

        if (mode === 'picker') {
          marker.on('dragend', (e) => {
            const pos = e.target.getLatLng()
            handleSelectCoords(pos.lat, pos.lng)
          })
        }
        customerMarkerRef.current = marker
      } else {
        customerMarkerRef.current.setLatLng([customerLocation.lat, customerLocation.lng])
      }
    } else if (customerMarkerRef.current) {
      map.removeLayer(customerMarkerRef.current)
      customerMarkerRef.current = null
    }
  }, [customerLocation, mode]) // eslint-disable-line

  // التعامل مع اختيار موقع على الخريطة
  const handleSelectCoords = (lat, lng) => {
    const coords = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) }
    setCustomerLocation(coords)

    const evaluation = evaluateDeliveryForLocation(coords, zones, deliverySettings)
    setDeliveryEvaluation(evaluation)

    onLocationChange({
      ...coords,
      ...evaluation,
    })

    if (mapInstanceRef.current) {
      mapInstanceRef.current.panTo([coords.lat, coords.lng])
    }
  }

  // أحداث النقر على الخريطة
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map) return

    const handleMapClick = (e) => {
      const { lat, lng } = e.latlng

      if (mode === 'admin' && isDrawing) {
        // إضافة نقطة مضلع جديد
        setDrawPoints((prev) => [...prev, [Number(lat.toFixed(6)), Number(lng.toFixed(6))]])
      } else if (mode === 'picker') {
        handleSelectCoords(lat, lng)
      }
    }

    map.on('click', handleMapClick)
    return () => map.off('click', handleMapClick)
  }, [mode, isDrawing, zones, deliverySettings]) // eslint-disable-line

  // تحديث خط الرسم التفاعلي أثناء رسم مضلع في وضع الأدمن
  useEffect(() => {
    if (!drawLayerRef.current) return
    drawLayerRef.current.clearLayers()

    if (drawPoints.length > 0) {
      drawPoints.forEach((pt) => {
        L.marker(pt, { icon: drawVertexIcon }).addTo(drawLayerRef.current)
      })

      if (drawPoints.length >= 2) {
        L.polyline(drawPoints, { color: newZoneColor, dashArray: '6, 6', weight: 3 }).addTo(drawLayerRef.current)
      }
      if (drawPoints.length >= 3) {
        L.polygon(drawPoints, { color: newZoneColor, fillColor: newZoneColor, fillOpacity: 0.35 }).addTo(drawLayerRef.current)
      }
    }
  }, [drawPoints, newZoneColor])

  // جلب موقع العميل الفعلي عبر GPS المتصفح
  const handleDetectGPS = () => {
    if (!('geolocation' in navigator)) {
      alert('متصفحك لا يدعم خاصية تحديد الموقع الجغرافي')
      return
    }

    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        handleSelectCoords(lat, lng)
        if (mapInstanceRef.current) {
          mapInstanceRef.current.flyTo([lat, lng], 14, { duration: 1.2 })
        }
      },
      (err) => {
        setLocating(false)
        console.warn('Geolocation error:', err)
        alert('تعذر تحديد موقعك بدقة. يرجى تفعيل إذن الموقع في متصفحك أو النقر على الخريطة لاختيار موقعك يدوياً.')
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    )
  }

  // أدمن: إنهاء الرسم وفتح نافذة تسمية النطاق وسعره
  const handleFinishDrawing = () => {
    if (drawPoints.length < 3) {
      alert('يرجى تحديد 3 نقاط على الأقل على الخريطة لتكوين مربع أو نطاق توصيل.')
      return
    }
    setNewZoneModalOpen(true)
  }

  const handleSaveNewZone = () => {
    if (!newZoneName.trim()) {
      alert('يرجى كتابة اسم النطاق (مثال: حي النرجس)')
      return
    }

    const newZone = {
      id: `zone-${Date.now()}`,
      name: newZoneName.trim(),
      price: Number(newZonePrice) || 10,
      color: newZoneColor,
      polygon: drawPoints,
    }

    onSaveZone(newZone)
    setIsDrawing(false)
    setDrawPoints([])
    setNewZoneModalOpen(false)
    setNewZoneName('')
  }

  // أدمن: إضافة قالب مربع سريع حول الفرع
  const handleAddQuickRadiusZone = (km, name, price, color) => {
    const lat = branchCoords.lat
    const lng = branchCoords.lng
    const latDelta = km / 111
    const lngDelta = km / (111 * Math.cos((lat * Math.PI) / 180))

    const boxPolygon = [
      [Number((lat + latDelta).toFixed(6)), Number((lng - lngDelta).toFixed(6))],
      [Number((lat + latDelta).toFixed(6)), Number((lng + lngDelta).toFixed(6))],
      [Number((lat - latDelta).toFixed(6)), Number((lng + lngDelta).toFixed(6))],
      [Number((lat - latDelta).toFixed(6)), Number((lng - lngDelta).toFixed(6))],
    ]

    const quickZone = {
      id: `zone-${Date.now()}`,
      name,
      price: Number(price),
      color,
      polygon: boxPolygon,
    }

    onSaveZone(quickZone)
  }

  return (
    <div className="delivery-map-wrapper">
      {/* شريط التحكم العلوي لوضع العميل */}
      {mode === 'picker' && (
        <div className="map-picker-topbar">
          <button
            type="button"
            className="btn-detect-gps"
            onClick={handleDetectGPS}
            disabled={locating}
          >
            {locating ? '⏳ جاري تحديد موقعك...' : '📍 تحديد موقعي الحالي تلقائياً'}
          </button>
          <div className="map-picker-hint">
            انقر على الخريطة أو اسحب الدبوس 📍 لتحديد منزلك بدقة
          </div>
        </div>
      )}

      {/* شريط التحكم العلوي لوضع الأدمن */}
      {mode === 'admin' && (
        <div className="map-admin-toolbar">
          <div className="admin-toolbar-actions">
            {!isDrawing ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setIsDrawing(true)
                    setDrawPoints([])
                  }}
                >
                  ✏️ رسم نطاق توصيل جديد على الخريطة
                </button>
                <div className="admin-quick-templates">
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>قوالب سريعة:</span>
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => handleAddQuickRadiusZone(4, 'نطاق مجاور للفرع (4 كم)', 10, '#1f8a4c')}
                  >
                    + مربع 4 كم (10 ريال)
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => handleAddQuickRadiusZone(8, 'نطاق متوسط (8 كم)', 15, '#b4720f')}
                  >
                    + مربع 8 كم (15 ريال)
                  </button>
                </div>
              </>
            ) : (
              <div className="drawing-active-bar">
                <span className="drawing-status-text">
                  🟢 وضع الرسم مفعّل: انقر على الخريطة لتحديد أركان المربع ({drawPoints.length} نقاط محددة)
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    onClick={handleFinishDrawing}
                    disabled={drawPoints.length < 3}
                  >
                    ✅ حفظ النطاق والتسعير
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => setDrawPoints((p) => p.slice(0, -1))}
                    disabled={drawPoints.length === 0}
                  >
                    ↩️ تراجع عن نقطة
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-xs"
                    onClick={() => {
                      setIsDrawing(false)
                      setDrawPoints([])
                    }}
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* حاوية الخريطة التفاعلية */}
      <div
        ref={mapContainerRef}
        style={{
          width: '100%',
          height: `${height}px`,
          borderRadius: '16px',
          overflow: 'hidden',
          zIndex: 1,
          border: '1.5px solid var(--line)',
        }}
      />

      {/* شريط نتيجة التقييم للعميل في الأسفل */}
      {mode === 'picker' && (
        <div
          className={`delivery-evaluation-bar ${
            !customerLocation
              ? 'pending'
              : deliveryEvaluation.isCovered
              ? 'covered'
              : 'uncovered'
          }`}
        >
          <div className="eval-icon">
            {!customerLocation ? '📍' : deliveryEvaluation.isCovered ? '🛵' : '⚠️'}
          </div>
          <div className="eval-content">
            <div className="eval-msg">
              {!customerLocation
                ? 'يرجى النقر على الخريطة أو زر تحديد الموقع لمعرفة سعر التوصيل 📍'
                : deliveryEvaluation.message}
            </div>
            {customerLocation && deliveryEvaluation.isCovered && deliveryEvaluation.fee != null && (
              <div className="eval-fee">
                سعر التوصيل لهذا النطاق: <strong>{deliveryEvaluation.fee} ريال</strong>
              </div>
            )}
          </div>
        </div>
      )}

      {/* نافذة تفاصيل النطاق الجديد للأدمن */}
      {newZoneModalOpen && (
        <div className="modal" onClick={() => setNewZoneModalOpen(false)}>
          <div className="box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <h3>تسمية نطاق التوصيل وتسعيره 🗺️</h3>
            <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>
              حدد اسم المنطقة التي قمت برسمها وسعر التوصيل الخاص بها للعملاء.
            </p>

            <div className="form-group" style={{ marginBottom: 12 }}>
              <label>اسم النطاق / الأحياء المشمولة:</label>
              <input
                type="text"
                placeholder="مثال: أحياء النرجس والياسمين"
                value={newZoneName}
                onChange={(e) => setNewZoneName(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-group" style={{ marginBottom: 12 }}>
              <label>سعر التوصيل لهذا النطاق (ريال):</label>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="مثال: 12"
                value={newZonePrice}
                onChange={(e) => setNewZonePrice(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 16 }}>
              <label>لون تمييز النطاق على الخريطة:</label>
              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                {['#1f8a4c', '#b4720f', '#6e1f27', '#2f6e9e', '#7d6558'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      background: c,
                      border: newZoneColor === c ? '3px solid #000' : '2px solid #fff',
                      cursor: 'pointer',
                    }}
                    onClick={() => setNewZoneColor(c)}
                  />
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setNewZoneModalOpen(false)}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSaveNewZone}
              >
                حفظ وإدراج النطاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة تعديل أو حذف نطاق موجود تم النقر عليه للأدمن */}
      {selectedZone && mode === 'admin' && (
        <div className="modal" onClick={() => setSelectedZone(null)}>
          <div className="box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 400 }}>
            <h3>إدارة نطاق: {selectedZone.name}</h3>
            <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>
              سعر التوصيل الحالي: <strong>{selectedZone.price} ريال</strong>
            </p>

            <div className="form-group" style={{ marginBottom: 14 }}>
              <label>تعديل السعر (ريال):</label>
              <input
                type="number"
                value={selectedZone.price}
                onChange={(e) =>
                  setSelectedZone({ ...selectedZone, price: Number(e.target.value) })
                }
              />
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between' }}>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  if (confirm(`هل أنت متأكد من حذف ${selectedZone.name}؟`)) {
                    onDeleteZone(selectedZone.id)
                    setSelectedZone(null)
                  }
                }}
              >
                🗑️ حذف النطاق
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSelectedZone(null)}
                >
                  إغلاق
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    onSaveZone(selectedZone)
                    setSelectedZone(null)
                  }}
                >
                  حفظ التعديل
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
