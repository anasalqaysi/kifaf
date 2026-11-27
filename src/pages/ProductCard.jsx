import { useStore, money } from '../store.jsx'

export function ProductCard({ p }) {
  const { addToCart, getProductAvailability } = useStore()
  const avail = getProductAvailability ? getProductAvailability(p) : { available: (p.stock || 0) > 0, maxServings: p.stock || 0 }
  const out = !p.isPreview && !avail.available
  return (
    <article className="kifaf-card">
      <div className="kifaf-card-img-wrap">
        {p.previewArt ? (
          <div className={`kifaf-preview-art ${p.previewArt}`} role="img" aria-label={p.name}>
            <span aria-hidden="true">{p.previewEmoji}</span>
          </div>
        ) : <img src={p.img} alt={p.name} loading="lazy" />}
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
