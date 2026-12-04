import { useState } from 'react'
import { useStore, money } from '../store.jsx'
import { normalizeProductImages } from '../utils/imageUpload.js'

export function ProductCard({ p }) {
  const { addToCart, getProductAvailability } = useStore()
  const avail = getProductAvailability ? getProductAvailability(p) : { available: (p.stock || 0) > 0, maxServings: p.stock || 0 }
  const out = !p.isPreview && !avail.available
  const { images } = normalizeProductImages(p)
  const [activeIdx, setActiveIdx] = useState(0)
  const safeIdx = images.length > 0 ? activeIdx % images.length : 0
  const currentSrc = images[safeIdx] || '/icon-192.png'

  const stepImage = (delta, e) => {
    e.stopPropagation()
    setActiveIdx((i) => (i + delta + images.length) % images.length)
  }

  return (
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
      </div>
      <div className="kifaf-card-bottom">
        <h2 className="kifaf-card-title">{p.name}</h2>
        {p.desc && <p className="kifaf-card-desc">{p.desc}</p>}
        <div className="kifaf-card-price">{money(p.price)}</div>
        <button
          className={`kifaf-add-btn${p.isPreview ? ' preview-only' : ''}`}
          disabled={out || p.isPreview}
          onClick={() => addToCart(p)}
          aria-label={out ? `نفدت كمية ${p.name}` : `إضافة ${p.name} للسلة`}
        >
          {!out && <span className="kifaf-add-symbol" aria-hidden="true">+</span>}
          {out ? 'غير متوفر' : 'أضف للسلة'}
        </button>
      </div>
    </article>
  )
}
