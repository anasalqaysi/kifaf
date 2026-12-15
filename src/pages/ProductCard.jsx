import { useState } from 'react'
import { useStore, money } from '../store.jsx'
import { normalizeProductImages } from '../utils/imageUpload.js'
import {
  getEffectiveProductPrice,
  computeCartLineUnitPrice,
} from '../utils/productHelpers.js'
import { useOverlay } from '../components/useOverlay.js'

function ProductAddonsModal({ p, onClose, onConfirm }) {
  const modalRef = useOverlay(onClose)
  const addons = Array.isArray(p.addons) ? p.addons : []
  const requiredAddons = addons.filter((a) => a.required)
  const optionalAddons = addons.filter((a) => !a.required)
  const [selectedIds, setSelectedIds] = useState(() =>
    requiredAddons.length === 1 ? [String(requiredAddons[0].id)] : []
  )

  const toggleAddon = (id) => {
    const strId = String(id)
    setSelectedIds((prev) =>
      prev.includes(strId) ? prev.filter((x) => x !== strId) : [...prev, strId]
    )
  }

  const selectedAddons = addons.filter((a) => selectedIds.includes(String(a.id)))
  const hasRequiredMet =
    requiredAddons.length === 0 ||
    requiredAddons.some((a) => selectedIds.includes(String(a.id)))
  const totalUnitPrice = computeCartLineUnitPrice(p, selectedAddons)
  const pricing = getEffectiveProductPrice(p)

  return (
    <>
      <div className="overlay" onClick={onClose} />
      <div
        ref={modalRef}
        tabIndex={-1}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={`خيارات وإضافات ${p.name}`}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 18 }}>{p.name}</h3>
            <div style={{ fontSize: 13, color: 'var(--gold-2)', marginTop: 2 }}>
              {money(pricing.finalPrice)}
              {pricing.hasDiscount && (
                <span style={{ color: 'var(--muted)', textDecoration: 'line-through', marginRight: 8, fontSize: 12 }}>
                  {money(pricing.basePrice)}
                </span>
              )}
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="إغلاق">×</button>
        </div>

        {p.desc && <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>{p.desc}</p>}

        {requiredAddons.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 14 }}>خيارات إجبارية</strong>
              <span className={hasRequiredMet ? 'tag-ok' : 'tag-err'} style={{ fontSize: 11 }}>
                {hasRequiredMet ? 'تم الاختيار' : 'اختر واحداً على الأقل'}
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {requiredAddons.map((addon) => {
                const checked = selectedIds.includes(String(addon.id))
                return (
                  <label
                    key={addon.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: `1px solid ${checked ? 'var(--gold-2)' : 'var(--line)'}`,
                      background: checked ? 'var(--card-2)' : 'transparent',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAddon(addon.id)}
                      />
                      <span>{addon.name}</span>
                    </span>
                    <span style={{ fontSize: 13, color: addon.price > 0 ? 'var(--gold-2)' : 'var(--muted)' }}>
                      {addon.price > 0 ? <>+{money(addon.price)}</> : 'مجاني'}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        )}

        {optionalAddons.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <strong style={{ fontSize: 14, display: 'block', marginBottom: 8 }}>إضافات اختيارية</strong>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {optionalAddons.map((addon) => {
                const checked = selectedIds.includes(String(addon.id))
                return (
                  <label
                    key={addon.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: `1px solid ${checked ? 'var(--gold-2)' : 'var(--line)'}`,
                      background: checked ? 'var(--card-2)' : 'transparent',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAddon(addon.id)}
                      />
                      <span>{addon.name}</span>
                    </span>
                    <span style={{ fontSize: 13, color: addon.price > 0 ? 'var(--gold-2)' : 'var(--muted)' }}>
                      {addon.price > 0 ? <>+{money(addon.price)}</> : 'مجاني'}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        )}

        <div className="actions" style={{ marginTop: 16, display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-gold"
            style={{ flex: 1 }}
            disabled={!hasRequiredMet}
            onClick={() => {
              onConfirm(selectedAddons)
              onClose()
            }}
          >
            إضافة للسلة — {money(totalUnitPrice)}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>إلغاء</button>
        </div>
      </div>
    </>
  )
}

export function ProductCard({ p }) {
  const { addToCart, getProductAvailability } = useStore()
  const avail = getProductAvailability ? getProductAvailability(p) : { available: (p.stock || 0) > 0, maxServings: p.stock || 0 }
  const out = !p.isPreview && !avail.available
  const { images } = normalizeProductImages(p)
  const [activeIdx, setActiveIdx] = useState(0)
  const [showAddons, setShowAddons] = useState(false)
  const safeIdx = images.length > 0 ? activeIdx % images.length : 0
  const currentSrc = images[safeIdx] || '/icon-192.png'
  const pricing = getEffectiveProductPrice(p)
  const hasAddons = Array.isArray(p.addons) && p.addons.length > 0

  const stepImage = (delta, e) => {
    e.stopPropagation()
    setActiveIdx((i) => (i + delta + images.length) % images.length)
  }

  const handleAddClick = () => {
    if (hasAddons) {
      setShowAddons(true)
    } else {
      addToCart(p, [])
    }
  }

  return (
    <>
      <article className="kifaf-card">
        <div className="kifaf-card-img-wrap">
          <img src={currentSrc} alt={p.name} loading="lazy" />
          {images.length > 1 && (
            <>
              <button
                type="button"
                className="kifaf-card-gallery-nav prev"
                aria-label="الصورة السابقة"
                onClick={(e) => stepImage(-1, e)}
              >
                ‹
              </button>
              <button
                type="button"
                className="kifaf-card-gallery-nav next"
                aria-label="الصورة التالية"
                onClick={(e) => stepImage(1, e)}
              >
                ›
              </button>
              <div className="kifaf-card-dots" aria-hidden="true">
                {images.map((_, idx) => (
                  <span key={idx} className={idx === safeIdx ? 'on' : ''} />
                ))}
              </div>
            </>
          )}
          {out && <span className="kifaf-out-badge">نفدت الكمية</span>}
          {!out && pricing.hasDiscount && (
            <span
              className="kifaf-out-badge"
              style={{ background: 'var(--burgundy, #6b1d2a)', color: '#fff' }}
            >
              خصم {pricing.discountPercent}%
            </span>
          )}
        </div>
        <div className="kifaf-card-bottom">
          <h2 className="kifaf-card-title">{p.name}</h2>
          {p.desc && <p className="kifaf-card-desc">{p.desc}</p>}
          <div className="kifaf-card-price" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span>{money(pricing.finalPrice)}</span>
            {pricing.hasDiscount && (
              <span style={{ fontSize: 12, color: 'var(--muted)', textDecoration: 'line-through', fontWeight: 400 }}>
                {money(pricing.basePrice)}
              </span>
            )}
          </div>
          <button
            className={`kifaf-add-btn${p.isPreview ? ' preview-only' : ''}`}
            disabled={out || p.isPreview}
            onClick={handleAddClick}
            aria-label={out ? `نفدت كمية ${p.name}` : `إضافة ${p.name} للسلة`}
          >
            {!out && <span className="kifaf-add-symbol" aria-hidden="true">+</span>}
            {out ? 'غير متوفر' : hasAddons ? 'اختر الإضافات' : 'أضف للسلة'}
          </button>
        </div>
      </article>

      {showAddons && (
        <ProductAddonsModal
          p={p}
          onClose={() => setShowAddons(false)}
          onConfirm={(selectedAddons) => addToCart(p, selectedAddons)}
        />
      )}
    </>
  )
}
