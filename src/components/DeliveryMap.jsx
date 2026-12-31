import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { I } from './icons.jsx'
import { useOverlay } from './useOverlay.js'
import { NumInput } from './NumInput.jsx'
import {
  DEFAULT_BRANCH_COORDS,
  evaluateDeliveryForLocation,
} from '../utils/deliveryZones.js'
import { logError } from '../store/helpers.js'

function escapeHtml(str) {
  if (str === null || str === undefined) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function MapDialog({ title, onClose, children }) {
  const ref = useOverlay(onClose)
  return <div className="modal map-dialog" onClick={onClose}>
    <div className="box" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
      <header className="dialog-heading"><h3>{title}</h3><button className="dialog-close" type="button" onClick={onClose} aria-label="إغلاق النافذة">✕</button></header>
      {children}
    </div>
  </div>
}

const createPinIcon = (className, color) => L.divIcon({
  className,
  html: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="32" viewBox="0 0 24 32" aria-hidden="true" style="display:block;margin:6px auto"><path d="M12 1C5.9 1 1 5.9 1 12c0 8 11 19 11 19s11-11 11-19C23 5.9 18.1 1 12 1Z" fill="${color}" stroke="#fffaf2" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="#fffaf2"/></svg>`,
  iconSize: [44, 44],
  iconAnchor: [22, 38],
  popupAnchor: [0, -32],
})
const branchIcon = createPinIcon('branch-map-marker', '#6e1f27')
const customerIcon = createPinIcon('customer-map-marker', '#b4352a')
const drawVertexIcon = L.divIcon({
  className: 'draw-map-marker',
  html: '<svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="6" fill="#1f8a4c" stroke="#fffaf2" stroke-width="2"/></svg>',
  iconSize: [44, 44],
    iconAnchor: [22, 22],
})

/**
 * خريطة تفاعلية مجانية 100% مبنية على Leaflet و OpenStreetMap
 * 1. وضع العميل (picker): خريطة نظيفة وسلسة لتحديد موقع التوصيل (لا تظهر المربعات للعميل إطلاقاً).
 * 2. وضع الإدارة (admin): رسم المربعات وإدارتها وتغيير موقع الفرع وتثبيته بسهولة.
 */
function DeliveryMapInner({
  mode = 'picker', // 'picker' | 'admin'
  zones = [],
  branchCoords = DEFAULT_BRANCH_COORDS,
  initialLocation = null,
  onLocationChange = () => {},
  onSaveZone = () => {},
  onDeleteZone = () => {},
  onUpdateBranchCoords = () => {},
  deliverySettings = {},
  height = 360,
}) {
  const mapContainerRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const branchMarkerRef = useRef(null)
  const customerMarkerRef = useRef(null)
  const zoneLayersRef = useRef([])
  const drawLayerRef = useRef(null)
  const isMountedRef = useRef(true)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  const safeBranchCoords = {
    lat: Number(branchCoords?.lat) || DEFAULT_BRANCH_COORDS.lat,
    lng: Number(branchCoords?.lng) || DEFAULT_BRANCH_COORDS.lng,
    name: branchCoords?.name || DEFAULT_BRANCH_COORDS.name,
  }

  const latestRef = useRef({
    zones,
    deliverySettings,
    onLocationChange,
    onUpdateBranchCoords,
    branchName: safeBranchCoords.name,
  })
  useEffect(() => {
    latestRef.current = {
      zones,
      deliverySettings,
      onLocationChange,
      onUpdateBranchCoords,
      branchName: safeBranchCoords.name,
    }
  })
  const handleSelectCoordsRef = useRef(null)

  const [customerLocation, setCustomerLocation] = useState(initialLocation)
  const [deliveryEvaluation, setDeliveryEvaluation] = useState(() =>
    evaluateDeliveryForLocation(initialLocation, zones, deliverySettings)
  )
  const [locating, setLocating] = useState(false)

  // حالة الرسم في وضع الأدمن
  const [isDrawing, setIsDrawing] = useState(false)
  const [isRelocatingBranch, setIsRelocatingBranch] = useState(false)
  const [drawPoints, setDrawPoints] = useState([])
  const [newZoneModalOpen, setNewZoneModalOpen] = useState(false)
  const [newZoneName, setNewZoneName] = useState('')
  const [newZonePrice, setNewZonePrice] = useState(12)
  const [newZoneColor, setNewZoneColor] = useState('#1f8a4c')
  const [selectedZone, setSelectedZone] = useState(null)

  // 1. تهيئة خريطة Leaflet
  useEffect(() => {
    if (!mapContainerRef.current) return

    const initialLat = customerLocation?.lat || safeBranchCoords.lat
    const initialLng = customerLocation?.lng || safeBranchCoords.lng

    try {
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

      // علامة موقع الفرع
      const bMarker = L.marker([safeBranchCoords.lat, safeBranchCoords.lng], {
        icon: branchIcon,
        title: 'موقع فرع كفاف',
        alt: 'موقع فرع كفاف',
        draggable: mode === 'admin',
        zIndexOffset: 1000,
      }).addTo(map)

      bMarker.bindPopup(`<strong>${escapeHtml(safeBranchCoords.name || 'فرع كفاف')}</strong><br/>نقطة انطلاق التوصيل`)

      if (mode === 'admin') {
        bMarker.on('dragend', (e) => {
          const pos = e.target.getLatLng()
          const updatedCoords = {
            lat: Number(pos.lat.toFixed(6)),
            lng: Number(pos.lng.toFixed(6)),
            name: latestRef.current.branchName,
          }
          latestRef.current.onUpdateBranchCoords(updatedCoords)
        })
      }

      branchMarkerRef.current = bMarker
      drawLayerRef.current = L.layerGroup().addTo(map)
      const resizeObserver = new ResizeObserver(() => map.invalidateSize({ pan: false }))
      resizeObserver.observe(mapContainerRef.current)

      return () => {
        resizeObserver.disconnect()
        try {
          map.remove()
        } catch {}
        mapInstanceRef.current = null
        branchMarkerRef.current = null
        customerMarkerRef.current = null
      }
    } catch (e) {
      logError('Error initializing map:', e)
    }
  }, []) // eslint-disable-line

  // تحديث مكان علامة الفرع عند تغير الإحداثيات
  useEffect(() => {
    if (branchMarkerRef.current && safeBranchCoords.lat && safeBranchCoords.lng) {
      try {
        branchMarkerRef.current.setLatLng([safeBranchCoords.lat, safeBranchCoords.lng])
        branchMarkerRef.current.setPopupContent(
          `<strong>${escapeHtml(safeBranchCoords.name || 'فرع كفاف')}</strong><br/>نقطة انطلاق التوصيل`
        )
      } catch {}
    }
  }, [safeBranchCoords.lat, safeBranchCoords.lng, safeBranchCoords.name])

  // 2. رسم نطاقات التوصيل (Polygons) على الخريطة
  // ملاحظة مهمة جداً: النطاقات والمربعات تُرسم حصراً للأدمن في لوحة التحكم، ولا تظهر للعميل نهائياً!
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map) return

    // إزالة الطبقات السابقة بأمان
    try {
      zoneLayersRef.current.forEach((l) => {
        try { map.removeLayer(l) } catch {}
      })
    } catch {}
    zoneLayersRef.current = []

    // النطاقات تُرسم فقط في لوحة تحكم الأدمن
    if (mode === 'admin' && Array.isArray(zones)) {
      zones.forEach((z) => {
        if (!z || !Array.isArray(z.polygon) || z.polygon.length < 3) return
        try {
          const poly = L.polygon(z.polygon, {
            color: z.color || '#6e1f27',
            fillColor: z.color || '#6e1f27',
            fillOpacity: 0.22,
            weight: 2.5,
            interactive: !isDrawing && !isRelocatingBranch,
          }).addTo(map)

          poly.bindTooltip(`<strong>${escapeHtml(z.name)}</strong><br/>سعر التوصيل: ${escapeHtml(z.price)} ريال`, {
            direction: 'center',
            className: 'zone-tooltip-badge',
          })

          poly.on('click', () => {
            setSelectedZone(z)
          })

          zoneLayersRef.current.push(poly)
        } catch {}
      })
    }
  }, [zones, mode, isDrawing, isRelocatingBranch])

  // التعامل مع اختيار موقع على الخريطة
  const handleSelectCoords = (lat, lng) => {
    if (!isMountedRef.current) return
    try {
      const coords = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) }
      setCustomerLocation(coords)

      const evaluation = evaluateDeliveryForLocation(
        coords,
        latestRef.current.zones,
        latestRef.current.deliverySettings
      )
      setDeliveryEvaluation(evaluation)

      latestRef.current.onLocationChange({
        ...coords,
        ...evaluation,
      })

      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.panTo([coords.lat, coords.lng])
        } catch {}
      }
    } catch (err) {
      logError('Error selecting location:', err)
    }
  }
  useEffect(() => {
    handleSelectCoordsRef.current = handleSelectCoords
  })

  // إعادة تقييم رسوم وتغطية التوصيل تلقائياً عند تحديث النطاقات أو الإعدادات من الخادم
  useEffect(() => {
    if (mode !== 'picker' || !customerLocation?.lat || !customerLocation?.lng) return
    const evaluation = evaluateDeliveryForLocation(customerLocation, zones, deliverySettings)
    // eslint-disable-next-line react/set-state-in-effect
    setDeliveryEvaluation(evaluation)
    latestRef.current.onLocationChange({
      ...customerLocation,
      ...evaluation,
    })
  }, [zones, deliverySettings, mode]) // eslint-disable-line

  // 3. تحديث موضع علامة العميل (Customer Marker)
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map) return

    if (customerLocation?.lat && customerLocation?.lng) {
      try {
        if (!customerMarkerRef.current) {
          const marker = L.marker([customerLocation.lat, customerLocation.lng], {
            icon: customerIcon,
            title: 'موقع التوصيل',
            alt: 'موقع التوصيل',
            draggable: mode === 'picker',
            zIndexOffset: 2000,
          }).addTo(map)

          if (mode === 'picker') {
            marker.on('dragend', (e) => {
              const pos = e.target.getLatLng()
              handleSelectCoordsRef.current?.(pos.lat, pos.lng)
            })
          }
          customerMarkerRef.current = marker
        } else {
          customerMarkerRef.current.setLatLng([customerLocation.lat, customerLocation.lng])
        }
      } catch (err) {
        logError('Error updating customer marker:', err)
      }
    } else if (customerMarkerRef.current) {
      try {
        map.removeLayer(customerMarkerRef.current)
      } catch {}
      customerMarkerRef.current = null
    }
  }, [customerLocation, mode]) // eslint-disable-line

  // أحداث النقر على الخريطة
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map) return

    const handleMapClick = (e) => {
      try {
        const { lat, lng } = e.latlng

        if (mode === 'admin') {
          if (isRelocatingBranch) {
            // تثبيت موقع الفرع الجديد
            const newCoords = {
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6)),
              name: safeBranchCoords.name || 'كفاف — فرع جازان',
            }
            onUpdateBranchCoords(newCoords)
            setIsRelocatingBranch(false)
          } else if (isDrawing) {
            // إضافة نقطة مضلع جديد
            setDrawPoints((prev) => [...prev, [Number(lat.toFixed(6)), Number(lng.toFixed(6))]])
          }
        } else if (mode === 'picker') {
          handleSelectCoords(lat, lng)
        }
      } catch (err) {
        logError('Map click error:', err)
      }
    }

    map.on('click', handleMapClick)
    return () => map.off('click', handleMapClick)
  }, [mode, isDrawing, isRelocatingBranch, zones, deliverySettings, safeBranchCoords]) // eslint-disable-line

  // تحديث خط الرسم التفاعلي أثناء رسم مضلع في وضع الأدمن
  useEffect(() => {
    if (!drawLayerRef.current) return
    try {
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
    } catch {}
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
        if (!isMountedRef.current) return
        setLocating(false)
        handleSelectCoordsRef.current?.(pos.coords.latitude, pos.coords.longitude)
      },
      () => {
        if (!isMountedRef.current) return
        setLocating(false)
        alert('تعذر الوصول إلى موقعك تلقائياً، يرجى النقر على موقعك في الخريطة لتحديده.')
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  // إنهاء الرسم وحفظ النطاق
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

  // إضافة قالب مربع سريع حول الفرع
  const handleAddQuickRadiusZone = (km, name, price, color) => {
    const lat = safeBranchCoords.lat
    const lng = safeBranchCoords.lng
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
    <div className="delivery-map-wrapper" data-mode={mode}>
      {/* شريط التحكم العلوي لوضع العميل */}
      {mode === 'picker' && (
        <div className="map-picker-topbar">
          <button
            type="button"
            className="btn-detect-gps"
            onClick={handleDetectGPS}
            disabled={locating}
          >
            {locating ?'جاري تحديد موقعك...' : 'تحديد موقعي الحالي تلقائياً'}
          </button>
          <div className="map-picker-hint">
            انقر على موقعك على الخريطة لتحديده بدقة
          </div>
        </div>
      )}

      {/* شريط التحكم العلوي لوضع الأدمن */}
      {mode === 'admin' && (
        <div className="map-admin-toolbar">
          <div className="admin-toolbar-actions">
            {!isDrawing && !isRelocatingBranch ? (
              <>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setIsDrawing(true)
                      setIsRelocatingBranch(false)
                      setDrawPoints([])
                    }}
                  >
                    رسم نطاق توصيل جديد على الخريطة
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setIsRelocatingBranch(true)
                      setIsDrawing(false)
                    }}
                  >
                    تحديد مكان الفرع على الخريطة
                  </button>
                </div>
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
            ) : isRelocatingBranch ? (
              <div className="drawing-active-bar" style={{ borderColor: 'var(--amber)', background: 'rgba(214,167,106,0.1)' }}>
                <span className="drawing-status-text" style={{ color: 'var(--cream)' }}>
                  وضع نقل الفرع مفعّل: انقر على الخريطة لتثبيت موقع الفرع، أو اسحب علامة موقع الفرع.
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => setIsRelocatingBranch(false)}
                >
                  إلغاء
                </button>
              </div>
            ) : (
              <div className="drawing-active-bar">
                <span className="drawing-status-text">
                  وضع الرسم مفعّل: انقر على الخريطة لتحديد أركان المربع ({drawPoints.length} نقاط محددة)
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    onClick={handleFinishDrawing}
                    disabled={drawPoints.length < 3}
                  >
                    حفظ النطاق والتسعير
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => setDrawPoints((p) => p.slice(0, -1))}
                    disabled={drawPoints.length === 0}
                  >
                    ↩ تراجع عن نقطة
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
        className="delivery-map-canvas"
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
              : deliveryEvaluation?.isCovered
              ? 'covered'
              : 'uncovered'
          }`}
        >
          <div className="eval-icon">
            {!customerLocation ? I.pin : deliveryEvaluation?.isCovered ? I.check : I.alert}
          </div>
          <div className="eval-content">
            <div className="eval-msg">
              {!customerLocation
                ?'يرجى النقر على الخريطة أو زر تحديد الموقع لمعرفة سعر التوصيل'
                : deliveryEvaluation?.isCovered
                ?'تم تحديد موقعك بنجاح'
                : (deliveryEvaluation?.message || 'الموقع غير مشمول بالتوصيل')}
            </div>
            {customerLocation && deliveryEvaluation?.isCovered && deliveryEvaluation?.fee != null && (
              <div className="eval-fee">
                سعر التوصيل: <strong>{deliveryEvaluation.fee} ريال</strong>
              </div>
            )}
          </div>
        </div>
      )}

      {/* نافذة تفاصيل النطاق الجديد للأدمن */}
      {newZoneModalOpen && (
        <MapDialog title="تسمية نطاق التوصيل وتسعيره" onClose={() => setNewZoneModalOpen(false)}>
            <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>
              حدد اسم المنطقة التي قمت برسمها وسعر التوصيل الخاص بها للعملاء.
            </p>

            <div className="form-group" style={{ marginBottom: 12 }}>
              <label>اسم النطاق / الأحياء المشمولة:</label>
              <input
                type="text"
                placeholder="مثال: حي الياسمين والنرجس"
                value={newZoneName}
                onChange={(e) => setNewZoneName(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-group" style={{ marginBottom: 12 }}>
              <label>سعر التوصيل لهذا النطاق (ريال):</label>
              <NumInput
                min="0"
                step="1"
                value={newZonePrice}
                onChange={(e) => setNewZonePrice(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 20 }}>
              <label>لون النطاق التمييزي على خريطة الأدمن:</label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <input
                  type="color"
                  value={newZoneColor}
                  onChange={(e) => setNewZoneColor(e.target.value)}
                  style={{ width: 44, height: 40, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>اختر لوناً مميزاً للمنطقة</span>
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
                حفظ النطاق
              </button>
            </div>
        </MapDialog>
      )}

      {/* نافذة تعديل / حذف نطاق محدد للأدمن */}
      {selectedZone && mode === 'admin' && (
        <MapDialog title={`نطاق: ${selectedZone.name}`} onClose={() => setSelectedZone(null)}>
            <p style={{ fontSize: 13, color: 'var(--muted)', margin: '6px 0 16px' }}>
              سعر التوصيل الحالي: <strong>{selectedZone.price} ريال</strong>
            </p>

            <div className="form-group" style={{ marginBottom: 16 }}>
              <label>تعديل سعر التوصيل:</label>
              <NumInput
                min="0"
                value={selectedZone.price}
                onChange={(e) => setSelectedZone({ ...selectedZone, price: Number(e.target.value) })}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  if (confirm(`هل أنت متأكد من حذف نطاق «${selectedZone.name}»؟`)) {
                    onDeleteZone(selectedZone.id)
                    setSelectedZone(null)
                  }
                }}
              >
                حذف النطاق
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
        </MapDialog>
      )}
    </div>
  )
}

/**
 * غلاف حماية عازل للأخطاء (Error Boundary) لضمان عدم تعطل الصفحة أبداً
 */
class MapErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }
  static getDerivedStateFromError() {
    return { hasError: true }
  }
  componentDidCatch(err) {
    logError('DeliveryMap error caught:', err)
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 18, background: 'rgba(234, 219, 200, 0.1)', borderRadius: 14, textAlign: 'center', border: '1px dashed var(--line)' }}>
          <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--cream)' }}>حدث تحديث في الخريطة، انقر لإعادة تحميلها</p>
          <button
            type="button"
            className="btn btn-gold btn-sm"
            onClick={() => this.setState({ hasError: false })}
          >
            إعادة تحميل الخريطة
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

export function DeliveryMap(props) {
  return (
    <MapErrorBoundary>
      <DeliveryMapInner {...props} />
    </MapErrorBoundary>
  )
}
