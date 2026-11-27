import { useState, useEffect } from 'react'
import { useStore } from '../store.jsx'
import { DeliveryMap } from '../components/DeliveryMap.jsx'
import { DEFAULT_BRANCH_COORDS } from '../utils/deliveryZones.js'
import { Field, Head } from './AdminShared.jsx'

export function DeliveryZonesManager() {
  const { db, saveDeliveryZone, deleteDeliveryZone, saveDeliverySettings, notify } = useStore()
  const zones = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
  const settings = db.deliverySettings || {}

  const [localSettings, setLocalSettings] = useState({
    defaultDeliveryFee: settings.defaultDeliveryFee ?? 10,
    allowOutsideDelivery: settings.allowOutsideDelivery ?? false,
    outsideDeliveryFee: settings.outsideDeliveryFee ?? 25,
    branchLat: settings.branchCoords?.lat ?? DEFAULT_BRANCH_COORDS.lat,
    branchLng: settings.branchCoords?.lng ?? DEFAULT_BRANCH_COORDS.lng,
    branchName: settings.branchCoords?.name ?? DEFAULT_BRANCH_COORDS.name,
  })

  // مزامنة الحقول المحلية فور وصول إعدادات الفرع من السيرفر
  const branchLat = db.deliverySettings?.branchCoords?.lat
  const branchLng = db.deliverySettings?.branchCoords?.lng
  const branchName = db.deliverySettings?.branchCoords?.name
  const defaultFee = db.deliverySettings?.defaultDeliveryFee
  const allowOutside = db.deliverySettings?.allowOutsideDelivery
  const outsideFee = db.deliverySettings?.outsideDeliveryFee

  useEffect(() => {
    if (branchLat != null || defaultFee != null) {
      // eslint-disable-next-line react/set-state-in-effect
      setLocalSettings({
        defaultDeliveryFee: defaultFee ?? 10,
        allowOutsideDelivery: allowOutside ?? false,
        outsideDeliveryFee: outsideFee ?? 25,
        branchLat: branchLat ?? DEFAULT_BRANCH_COORDS.lat,
        branchLng: branchLng ?? DEFAULT_BRANCH_COORDS.lng,
        branchName: branchName ?? DEFAULT_BRANCH_COORDS.name,
      })
    }
  }, [branchLat, branchLng, branchName, defaultFee, allowOutside, outsideFee])

  const [mapLinkInput, setMapLinkInput] = useState('')

  const handleUpdateBranchCoords = (newCoords) => {
    setLocalSettings((prev) => ({
      ...prev,
      branchLat: newCoords.lat,
      branchLng: newCoords.lng,
      branchName: newCoords.name || prev.branchName,
    }))
    saveDeliverySettings({
      branchCoords: newCoords,
    })
    notify(`تم تثبيت موقع الفرع بنجاح (${newCoords.lat}, ${newCoords.lng})`)
  }

  const handleParseMapLinkOrCoords = (str) => {
    if (!str || !str.trim()) return
    const trimmed = str.trim()
    const match = trimmed.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/) || trimmed.match(/[@?&]q?=?(-?\d+\.\d+),(-?\d+\.\d+)/)
    if (match) {
      const lat = Number(match[1])
      const lng = Number(match[2])
      handleUpdateBranchCoords({
        lat,
        lng,
        name: localSettings.branchName || 'فرع كفاف',
      })
      setMapLinkInput('')
    } else {
      alert('يرجى لصق إحداثيات صحيحة (مثال: 24.774265, 46.638547) أو رابط Google Maps صالح')
    }
  }

  const handleDetectBranchGPS = () => {
    if (!('geolocation' in navigator)) {
      alert('متصفحك لا يدعم تحديد الموقع')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6))
        const lng = Number(pos.coords.longitude.toFixed(6))
        handleUpdateBranchCoords({
          lat,
          lng,
          name: localSettings.branchName || 'فرع كفاف',
        })
      },
      () => alert('تعذر جلب موقعك عبر GPS، يمكنك النقر على الخريطة لتحديده مباشرة')
    )
  }

  const handleSaveGeneralSettings = (e) => {
    e.preventDefault()
    saveDeliverySettings({
      defaultDeliveryFee: Number(localSettings.defaultDeliveryFee),
      allowOutsideDelivery: Boolean(localSettings.allowOutsideDelivery),
      outsideDeliveryFee: Number(localSettings.outsideDeliveryFee),
      branchCoords: {
        lat: Number(localSettings.branchLat),
        lng: Number(localSettings.branchLng),
        name: localSettings.branchName,
      },
    })
  }

  return (
    <>
      <Head title="خريطة ونطاقات التوصيل" />

      <div className="panel" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>خريطة رسم النطاقات والتسعير الجغرافي</h3>
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '4px 0 0' }}>
              انقر على زر «رسم نطاق توصيل جديد» ثم انقر على الخريطة لتحديد زوايا المربع أو المضلع لتحديد سعره للعملاء.
            </p>
          </div>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>
            إجمالي النطاقات المفعّلة: <strong>{zones.length}</strong>
          </div>
        </div>

        <DeliveryMap
          mode="admin"
          zones={zones}
          branchCoords={settings.branchCoords || DEFAULT_BRANCH_COORDS}
          deliverySettings={settings}
          onSaveZone={saveDeliveryZone}
          onDeleteZone={deleteDeliveryZone}
          onUpdateBranchCoords={handleUpdateBranchCoords}
          height={480}
        />
      </div>

      <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 16 }}>
        {/* قائمة النطاقات الحالية */}
        <div className="panel">
          <h3 style={{ marginBottom: 12 }}>النطاقات الجغرافية المسجلة ({zones.length})</h3>
          {zones.length === 0 ? (
            <div style={{ color: 'var(--muted)', fontSize: 13, padding: 16, textAlign: 'center' }}>
              لا توجد نطاقات مرسومة بعد. ابدأ برسم نطاق جديد من الخريطة أعلاه.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {zones.map((z) => (
                <div
                  key={z.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--line)',
                    background: 'var(--card)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: '50%',
                        background: z.color || '#6e1f27',
                        flexShrink: 0,
                      }}
                    />
                    <div>
                      <strong>{z.name}</strong>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                        مضلع من {z.polygon?.length || 0} نقاط
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontWeight: 700, color: 'var(--brand-wine)', fontSize: 15 }}>
                      {z.price} ريال
                    </span>
                    <button
                      type="button"
                      className="btn btn-danger btn-xs"
                      onClick={() => {
                        if (confirm(`هل أنت متأكد من حذف نطاق ${z.name}؟`)) {
                          deleteDeliveryZone(z.id)
                        }
                      }}
                    >
                      حذف
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* سياسة وإعدادات التوصيل العامة */}
        <div className="panel">
          <h3 style={{ marginBottom: 12 }}>سياسة التسعير العامة</h3>
          <form onSubmit={handleSaveGeneralSettings} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Field label="اسم وموقع الفرع على الخريطة:">
              <input
                type="text"
                value={localSettings.branchName}
                onChange={(e) => setLocalSettings({ ...localSettings, branchName: e.target.value })}
                placeholder="اسم الفرع"
              />
            </Field>

            <div style={{ background: 'var(--bg-2)', padding: 12, borderRadius: 10, border: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--gold-2)' }}>تحديد ونقل موقع الفرع:</span>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={handleDetectBranchGPS}
                >
                  جلب موقعي الحالي كفرع (GPS)
                </button>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  placeholder="الصق رابط Google Maps أو إحداثيات (مثال: 24.774265, 46.638547)"
                  value={mapLinkInput}
                  onChange={(e) => setMapLinkInput(e.target.value)}
                  style={{ fontSize: 12 }}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => handleParseMapLinkOrCoords(mapLinkInput)}
                >
                  تطبيق
                </button>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
                يمكنك أيضاً النقر على زر «تحديد مكان الفرع على الخريطة» بالأعلى أو سحب علامة موقع الفرع لنقله.
              </p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="خط العرض (Latitude):">
                <input
                  type="number"
                  step="any"
                  value={localSettings.branchLat}
                  onChange={(e) => setLocalSettings({ ...localSettings, branchLat: e.target.value })}
                />
              </Field>
              <Field label="خط الطول (Longitude):">
                <input
                  type="number"
                  step="any"
                  value={localSettings.branchLng}
                  onChange={(e) => setLocalSettings({ ...localSettings, branchLng: e.target.value })}
                />
              </Field>
            </div>

            <Field label="سعر التوصيل الافتراضي (إذا لم يُحدد موقع العميل):">
              <input
                type="number"
                min="0"
                value={localSettings.defaultDeliveryFee}
                onChange={(e) => setLocalSettings({ ...localSettings, defaultDeliveryFee: e.target.value })}
              />
            </Field>

            <div style={{ padding: '8px 0' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  style={{ width: 18, height: 18 }}
                  checked={localSettings.allowOutsideDelivery}
                  onChange={(e) => setLocalSettings({ ...localSettings, allowOutsideDelivery: e.target.checked })}
                />
                السماح بالتوصيل للمواقع الواقعة خارج النطاقات المرسومة؟
              </label>
              <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 28px 0 0' }}>
                (إذا تم تعطيله، يُمنع إتمام طلب التوصيل للعملاء خارج النطاقات حفاظاً على حرارة وسرعة وصول القهوة)
              </p>
            </div>

            {localSettings.allowOutsideDelivery && (
              <Field label="سعر التوصيل للمواقع خارج النطاق (ريال):">
                <input
                  type="number"
                  min="0"
                  value={localSettings.outsideDeliveryFee}
                  onChange={(e) => setLocalSettings({ ...localSettings, outsideDeliveryFee: e.target.value })}
                />
              </Field>
            )}

            <button type="submit" className="btn btn-primary" style={{ marginTop: 6 }}>
              حفظ سياسة التوصيل
            </button>
          </form>
        </div>
      </div>
    </>
  )
}
