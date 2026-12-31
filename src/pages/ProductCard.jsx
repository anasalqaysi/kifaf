import { useState } from 'react'
import { useStore, money } from '../store.jsx'
import { normalizeProductImages } from '../utils/imageUpload.js'
import {
  getEffectiveProductPrice,
  computeCartLineUnitPrice,
} from '../utils/productHelpers.js'
import { useOverlay } from '../components/useOverlay.js'
import { formatLeadTimeBadge } from '../utils/preorder.js'

function ProductImageLightbox({ images, initialIndex = 0, title, onClose }) {
  const modalRef = useOverlay(onClose)
  const [idx, setIdx] = useState(initialIndex)
  const safeIdx = images.length > 0 ? idx % images.length : 0
  const src = images[safeIdx] || '/icon-192.png'

  return (
    <div
      className="modal product-lightbox-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`معاينة صورة ${title}`}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div ref={modalRef} tabIndex={-1} className="product-lightbox-inner">
        <button
          type="button"
          className="product-lightbox-close"
          onClick={onClose}
          aria-label="إغلاق المعاينة"
        >
          ×
        </button>

        <div className="product-lightbox-stage">
          <img src={src} alt={title} className="product-lightbox-img" />
          {images.length > 1 && (
            <>
              <button
                type="button"
                className="product-lightbox-nav prev"
                aria-label="الصورة السابقة"
                onClick={() => setIdx((i) => (i - 1 + images.length) % images.length)}
              >
                ‹
              </button>
              <button
                type="button"
                className="product-lightbox-nav next"
                aria-label="الصورة التالية"
                onClick={() => setIdx((i) => (i + 1) % images.length)}
              >
                ›
              </button>
            </>
          )}
        </div>

        <div className="product-lightbox-caption">
          <span>{title}</span>
          {images.length > 1 && <small>{safeIdx + 1} / {images.length}</small>}
        </div>
      </div>
    </div>
  )
}

function ProductAddonsModal({ p, onClose, onConfirm, onOpenLightbox }) {
  const modalRef = useOverlay(onClose)
  const addons = Array.isArray(p.addons) ? p.addons : []
  const requiredAddons = addons.filter((a) => a.required)
  const optionalAddons = addons.filter((a) => !a.required)
  const isSingleRequired = requiredAddons.some((a) => a.singleSelect)
  const requiredIdsSet = new Set(requiredAddons.map((a) => String(a.id)))
  const [selectedIds, setSelectedIds] = useState(() => {
    const firstAvailableRequired = requiredAddons.find((a) => a.available !== false)
    return (requiredAddons.length === 1 || isSingleRequired) && firstAvailableRequired
      ? [String(firstAvailableRequired.id)]
      : []
  })

  const toggleAddon = (addon) => {
    if (addon.available === false) return
    const strId = String(addon.id)
    setSelectedIds((prev) => {
      if (addon.required && isSingleRequired) {
        const withoutRequired = prev.filter((x) => !requiredIdsSet.has(x))
        return [...withoutRequired, strId]
      }
      return prev.includes(strId) ? prev.filter((x) => x !== strId) : [...prev, strId]
    })
  }

  const selectedAddons = addons.filter((a) => a.available !== false && selectedIds.includes(String(a.id)))
  const hasRequiredMet =
    requiredAddons.length === 0 ||
    requiredAddons.some((a) => a.available !== false && selectedIds.includes(String(a.id)))
  const totalUnitPrice = computeCartLineUnitPrice(p, selectedAddons)
  const pricing = getEffectiveProductPrice(p)

  const { images } = normalizeProductImages(p)
  const activeOptionWithImg = [...selectedAddons].reverse().find((a) => a.img)
  const thumbSrc = activeOptionWithImg?.img || images[0] || '/icon-192.png'

  return (
    <div
      className="modal product-options-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`خيارات وإضافات ${p.name}`}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div ref={modalRef} tabIndex={-1} className="box product-options-sheet">
        <div className="product-options-handle" aria-hidden="true" />

        <div className="product-options-head">
          <button
            type="button"
            className="product-options-thumb-btn"
            onClick={() => onOpenLightbox([thumbSrc])}
            aria-label={`تكبير صورة ${p.name}`}
          >
            <img src={thumbSrc} alt={p.name} className="product-options-thumb" key={thumbSrc} />
          </button>
          <div className="product-options-info">
            <h3>{p.name}</h3>
            {p.desc && <p>{p.desc}</p>}
            <div className="product-options-base-price">
              {money(totalUnitPrice)}
              {pricing.hasDiscount && (
                <span className="product-options-old-price">{money(pricing.basePrice)}</span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="product-options-close"
            onClick={onClose}
            aria-label="إغلاق"
          >
            ×
          </button>
        </div>

        {requiredAddons.length > 0 && (
          <div className="product-options-group">
            <div className="product-options-group-head">
              <strong>{p.requiredAddonsTitle || 'خيارات إجبارية'}</strong>
              <span className={hasRequiredMet ? 'tag-ok' : 'tag-err'}>
                {hasRequiredMet ? 'مطلوب' : 'اختر واحداً'}
              </span>
            </div>
            <div className="product-options-list">
              {requiredAddons.map((addon) => {
                const unavailable = addon.available === false
                const checked = !unavailable && selectedIds.includes(String(addon.id))
                return (
                  <label
                    key={addon.id}
                    className={`addon-option-row${checked ? ' selected' : ''}${unavailable ? ' unavailable' : ''}`}
                    style={unavailable ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
                  >
                    <span className="addon-option-main">
                      <input
                        type={isSingleRequired ? 'radio' : 'checkbox'}
                        name={isSingleRequired ? `required-${p.id}` : undefined}
                        checked={checked}
                        disabled={unavailable}
                        onChange={() => toggleAddon(addon)}
                      />
                      {addon.img && <img src={addon.img} alt="" className="addon-option-thumb" />}
                      <span className="addon-option-name">
                        {addon.name}
                        {unavailable && <small style={{ marginRight: 6, color: 'var(--red, #c62828)', fontWeight: 600 }}>(نفدت الكمية)</small>}
                      </span>
                    </span>
                    <span className={`addon-option-price${addon.price > 0 ? ' extra' : ''}`}>
                      {unavailable ? 'غير متوفر' : (addon.price > 0 ? <>+{money(addon.price)}</> : money(pricing.finalPrice))}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        )}

        {optionalAddons.length > 0 && (
          <div className="product-options-group">
            <div className="product-options-group-head">
              <strong>إضافات اختيارية</strong>
            </div>
            <div className="product-options-list">
              {optionalAddons.map((addon) => {
                const unavailable = addon.available === false
                const checked = !unavailable && selectedIds.includes(String(addon.id))
                return (
                  <label
                    key={addon.id}
                    className={`addon-option-row${checked ? ' selected' : ''}${unavailable ? ' unavailable' : ''}`}
                    style={unavailable ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
                  >
                    <span className="addon-option-main">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={unavailable}
                        onChange={() => toggleAddon(addon)}
                      />
                      {addon.img && <img src={addon.img} alt="" className="addon-option-thumb" />}
                      <span className="addon-option-name">
                        {addon.name}
                        {unavailable && <small style={{ marginRight: 6, color: 'var(--red, #c62828)', fontWeight: 600 }}>(نفدت الكمية)</small>}
                      </span>
                    </span>
                    <span className={`addon-option-price${addon.price > 0 ? ' extra' : ''}`}>
                      {unavailable ? 'غير متوفر' : (addon.price > 0 ? <>+{money(addon.price)}</> : 'مجاني')}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        )}

        <div className="product-options-footer">
          <button
            type="button"
            className="btn product-options-confirm"
            disabled={!hasRequiredMet}
            onClick={() => {
              onConfirm(selectedAddons)
              onClose()
            }}
          >
            <span>إضافة للسلة</span>
            <span className="product-options-confirm-total">{money(totalUnitPrice)}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export function ProductCard({ p }) {
  const { addToCart, getProductAvailability } = useStore()
  const avail = getProductAvailability ? getProductAvailability(p) : { available: (p.stock || 0) > 0, maxServings: p.stock || 0 }
  const out = !p.isPreview && !avail.available
  const { images } = normalizeProductImages(p)
  const addons = Array.isArray(p.addons) ? p.addons : []
  const [activeIdx, setActiveIdx] = useState(0)
  const [showAddons, setShowAddons] = useState(false)
  const [lightboxState, setLightboxState] = useState(null)
  const safeIdx = images.length > 0 ? activeIdx % images.length : 0
  const currentSrc = images[safeIdx] || '/icon-192.png'
  const pricing = getEffectiveProductPrice(p)
  const hasAddons = addons.length > 0
  const preorderBadge = formatLeadTimeBadge(p.leadTimeHours)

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

  const openCardLightbox = () => {
    const gallery = images.length > 0 ? images : [currentSrc]
    setLightboxState({ images: gallery, index: safeIdx })
  }

  return (
    <>
      <article className="kifaf-card">
        <div className="kifaf-card-img-wrap">
          <button
            type="button"
            className="kifaf-card-img-btn"
            onClick={openCardLightbox}
            aria-label={`عرض صورة ${p.name} بحجم كامل`}
          >
            <img src={currentSrc} alt={p.name} loading="lazy" />
          </button>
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
          {preorderBadge && (
            <p
              className="kifaf-card-preorder"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                margin: 0,
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--brand-burgundy, #6e1f27)',
                opacity: 0.78,
                lineHeight: 1.4,
              }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
                <circle cx="12" cy="12" r="9.5" />
                <polyline points="12 7 12 12 15.5 14" />
              </svg>
              <span>{preorderBadge}</span>
            </p>
          )}
          {p.desc && <p className="kifaf-card-desc">{p.desc}</p>}
          <div className="kifaf-card-actions">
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
              <span className="kifaf-add-label">
                {out ? 'غير متوفر' : hasAddons ? 'تخصيص' : 'أضف للسلة'}
              </span>
            </button>
          </div>
        </div>
      </article>

      {showAddons && (
        <ProductAddonsModal
          p={p}
          onClose={() => setShowAddons(false)}
          onConfirm={(selectedAddons) => addToCart(p, selectedAddons)}
          onOpenLightbox={(imgs) => setLightboxState({ images: imgs, index: 0 })}
        />
      )}

      {lightboxState && (
        <ProductImageLightbox
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          title={p.name}
          onClose={() => setLightboxState(null)}
        />
      )}
    </>
  )
}
