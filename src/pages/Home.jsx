import { useStore } from '../store.jsx'
import { ProductCard } from './ProductCard.jsx'

export function Home() {
  const { db } = useStore()
  const items = (db.products || []).filter((p) => p.active !== false)

  const categoryName = (product) => {
    const category = (db.categories || []).find((c) => String(c.id) === String(product.cat))
    return category?.name || ''
  }

  const productKind = (product) => {
    const name = `${product.name || ''} ${categoryName(product)}`.toLocaleLowerCase('ar')
    if (/ماتشا|matcha/.test(name)) return 'matcha'
    if (/حلا|حلى|حلويات|كيك|كعك|كرواسون|كوكي|براوني|تشيزكيك|وافل|تارت|دونات|سينابون|dessert|sweet/.test(name)) return 'sweets'
    if (/قهوة|coffee|v60|اسبريسو|إسبريسو|امريكانو|أمريكانو|كابتشينو|لاتيه|موكا|كولد برو|فلات وايت|كورتادو/.test(name)) return 'coffee'
    return null
  }

  const previewCatalog = [
    {
      kind: 'coffee', target: 4,
      products: [
        { id: 'preview-coffee-spanish', name: 'سبانش لاتيه', desc: 'إسبريسو مع حليب مبخر ولمسة حلاوة متوازنة.', price: 23, img: '/img/hot.jpg' },
        { id: 'preview-coffee-americano', name: 'أمريكانو مثلج', desc: 'إسبريسو بطابع غني يقدم باردًا ومنعشًا.', price: 18, img: '/img/v60.jpg' },
        { id: 'preview-coffee-flatwhite', name: 'فلات وايت', desc: 'قهوة مركزة مع طبقة حليب ناعمة.', price: 21, img: '/img/hot.jpg' },
        { id: 'preview-coffee-coldbrew', name: 'كولد برو', desc: 'قهوة منقوعة على البارد بطعم هادئ.', price: 22, img: '/img/v60.jpg' },
      ],
    },
    {
      kind: 'matcha', target: 4,
      products: [
        { id: 'preview-matcha-strawberry', name: 'ماتشا فراولة', desc: 'ماتشا يابانية مع حليب وفراولة.', price: 27, img: '/img/matcha.jpg' },
        { id: 'preview-matcha-vanilla', name: 'ماتشا فانيلا', desc: 'ماتشا ناعمة مع لمسة فانيلا خفيفة.', price: 26, img: '/img/matcha.jpg' },
        { id: 'preview-matcha-cloud', name: 'ماتشا كلاود', desc: 'ماتشا باردة تعلوها رغوة حليب مخملية.', price: 28, img: '/img/matcha.jpg' },
        { id: 'preview-matcha-coconut', name: 'ماتشا جوز الهند', desc: 'ماتشا باردة مع حليب جوز الهند.', price: 28, img: '/img/matcha.jpg' },
      ],
    },
    {
      kind: 'sweets', target: 3,
      products: [
        { id: 'preview-sweet-cookie', name: 'كوكيز شوكولاتة', desc: 'كوكيز طريّة بقطع الشوكولاتة.', price: 14, previewArt: 'preview-cookie-art', previewEmoji: '🍪' },
        { id: 'preview-sweet-cheesecake', name: 'تشيزكيك فستق', desc: 'تشيزكيك كريمي مع طبقة فستق.', price: 22, previewArt: 'preview-cake-art', previewEmoji: '🍰' },
        { id: 'preview-sweet-croissant', name: 'كرواسون لوتس', desc: 'كرواسون هش بحشوة كريمة اللوتس.', price: 18, previewArt: 'preview-croissant-art', previewEmoji: '🥐' },
      ],
    },
  ]

  const demoItems = import.meta.env.DEV
    ? previewCatalog.flatMap((group) => {
        const existingCount = items.filter((product) => productKind(product) === group.kind).length
        return group.products
          .slice(0, Math.max(0, group.target - existingCount))
          .map((product) => ({ ...product, cat: 'iced', stock: 10, active: true, isPreview: true }))
      })
    : []
  const displayItems = [...items, ...demoItems]

  const featuredGroups = [
    { id: 'coffee', title: 'القهوة' },
    { id: 'matcha', title: 'الماتشا' },
    { id: 'sweets', title: 'الحلا' },
  ]
  const assigned = new Set()
  const groups = featuredGroups
    .map((group) => {
      const products = displayItems.filter((product) => productKind(product) === group.id)
      products.forEach((product) => assigned.add(product.id))
      return { ...group, products }
    })
    .filter((group) => group.products.length > 0)

  const categoryGroups = (db.categories || [])
    .map((category) => ({
      id: `category-${category.id}`,
      title: category.name,
      products: displayItems.filter((product) => String(product.cat) === String(category.id) && !assigned.has(product.id)),
    }))
    .filter((group) => group.products.length > 0)

  categoryGroups.forEach((group) => group.products.forEach((product) => assigned.add(product.id)))
  const uncategorized = displayItems.filter((product) => !assigned.has(product.id))
  if (uncategorized.length) categoryGroups.push({ id: 'category-other', title: 'أصناف متنوعة', products: uncategorized })
  groups.push(...categoryGroups)

  return (
    <div className="kifaf-page-container">
      <header className="menu-intro">
        <span className="menu-kicker">قائمة كفاف</span>
        <h1 className="menu-heading" id="menu-heading">اختَر مزاجك</h1>
        <p>قهوة، ماتشا، وحلا… أشياء طيبة لكل وقت.</p>
      </header>

      {groups.length > 1 && (
        <nav className="menu-category-nav" aria-label="أقسام القائمة">
          {groups.map((group) => (
            <a key={group.id} href={`#${group.id}`}>
              <span>{group.title}</span>
              <span className="menu-category-count">{group.products.length}</span>
            </a>
          ))}
        </nav>
      )}

      {displayItems.length === 0 && <div className="panel empty"><h2>المنيو قيد التحديث</h2><p>نجهّز لك خياراتنا. تفضل بزيارتنا قريبًا.</p></div>}

      {groups.map((group) => (
        <section className="menu-category-section" id={group.id} key={group.id} aria-labelledby={`${group.id}-heading`}>
          <div className="menu-category-heading">
            <div>
              <span className="menu-section-kicker">من قائمة كفاف</span>
              <h2 id={`${group.id}-heading`}>{group.title}</h2>
            </div>
            <span className="menu-section-count">
              {group.products.length === 1 ? 'صنف واحد' : group.products.length === 2 ? 'صنفان' : `${group.products.length} أصناف`}
            </span>
          </div>
          <div className="kifaf-cards-grid">
            {group.products.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
        </section>
      ))}
    </div>
  )
}

/** المنيو هو الصفحة الرئيسية */
export const Menu = Home
