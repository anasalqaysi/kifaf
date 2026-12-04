import { useState } from 'react'
import { useStore, money } from '../store.jsx'
import { getMaxServings } from '../utils/inventory.js'
import { buildCostTree } from '../utils/costing.js'
import { normalizeProductImages } from '../utils/imageUpload.js'
import { formatAmount } from '../utils/pricing.js'
import { ResponsiveTable } from '../components/ResponsiveTable.jsx'
import { Modal, Field, Head, Switch } from './AdminShared.jsx'
import { RecipeEditor } from './RecipeEditor.jsx'
import { ProductImagesUploader } from './ProductImagesUploader.jsx'

export function Products() {
  const { db, api } = useStore()
  const [ed, setEd] = useState(null)
  const [catEd, setCatEd] = useState(false)

  const ingredients = db.ingredients || []
  const preparations = db.preparations || []

  const blank = {
    name: '', desc: '', price: 0, cat: db.categories[0]?.id, img: '', images: [], stock: 20, minStock: 5, active: true,
    recipe: [],
  }

  const set = (k) => (e) => setEd({ ...ed, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value })
  const edHasRecipe = Boolean(ed?.recipe && ed.recipe.length > 0)

  return (
    <>
      <Head title="المنتجات والمنيو">
        <button className="btn btn-ghost btn-sm" onClick={() => setCatEd(true)}>التصنيفات</button>
        <button className="btn btn-gold btn-sm" onClick={() => setEd(blank)}>+ منتج جديد</button>
      </Head>
      <div className="panel tbl-wrap"><ResponsiveTable className="products-table">
        <thead><tr><th>الصورة</th><th>الاسم</th><th>التصنيف</th><th>السعر</th><th>المكونات والتكلفة</th><th>المخزون</th><th>ظاهر</th><th>الإجراءات</th></tr></thead>
        <tbody>{db.products.map((p) => {
          const recipeItems = p.recipe || []
          const hasRecipe = recipeItems.length > 0
          const possible = hasRecipe ? getMaxServings(recipeItems, ingredients, preparations).maxServings : null
          const costInfo = hasRecipe ? buildCostTree(recipeItems, { ingredients, preparations }) : null
          const margin = costInfo && p.price > 0 ? Math.round(((p.price - costInfo.totalCost) / p.price) * 100) : null
          const { images, img } = normalizeProductImages(p)
          return (
            <tr key={p.id}>
              <td>
                <div style={{ position: 'relative', display: 'inline-block' }}>
                  <img className="thumb" src={img || '/icon-192.png'} alt="" />
                  {images.length > 1 && (
                    <span className="thumb-count-badge">{images.length}</span>
                  )}
                </div>
              </td>
              <td>
                <div style={{ fontWeight: 600 }}>{p.name}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.desc}</div>
              </td>
              <td>{db.categories.find((c) => c.id === p.cat)?.name}</td>
              <td>{money(p.price)}</td>
              <td>
                {!hasRecipe ? <span style={{ color: 'var(--muted)', fontSize: 12 }}>بدون وصفة</span> : (
                  <div>
                    <span className="tag-ok">{recipeItems.length} مكونات</span>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                      التكلفة: <strong style={{ color: 'var(--cream)' }}>{formatAmount(costInfo.totalCost)} ريال</strong>
                      {margin !== null && <span> · الربح {margin}%</span>}
                    </div>
                    {possible !== null && (
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                        يكفي لتحضير: <strong style={{ color: 'var(--gold-2)' }}>{possible}</strong> قطعة
                      </div>
                    )}
                  </div>
                )}
              </td>
              <td>{hasRecipe ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>حسب الوصفة</span> : p.stock}</td>
              <td><Switch on={p.active} onChange={(v) => api.products.save({ ...p, active: v })} /></td>
              <td className="actions"><button className="btn btn-ghost btn-sm" onClick={() => setEd(p)}>تعديل والوصفة</button>
                <button className="btn btn-danger btn-sm" onClick={() => confirm('حذف المنتج؟') && api.products.remove(p.id)}>حذف</button></td>
            </tr>
          )
        })}</tbody>
      </ResponsiveTable></div>

      {ed && (
        <Modal title={ed.id ? `تعديل: ${ed.name}` : 'منتج جديد'} onClose={() => setEd(null)}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); api.products.save(ed); setEd(null) }}>
            <Field label="الاسم"><input required value={ed.name} onChange={set('name')} /></Field>
            <Field label="الوصف"><textarea rows="2" value={ed.desc} onChange={set('desc')} /></Field>
            <div className="two compact-fields">
              <Field label="السعر بالريال السعودي"><input type="number" min="0" step="0.5" required value={ed.price} onChange={set('price')} /></Field>
              <Field label="التصنيف"><select value={ed.cat} onChange={set('cat')}>{db.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            </div>
            {edHasRecipe ? (
              <div style={{ fontSize: 12, color: 'var(--muted)', background: 'var(--card-2)', padding: '8px 12px', borderRadius: 10, border: '1px solid var(--line)' }}>
                هذا المنتج مرتبط بوصفة؛ التوفر والمخزون يُحسبان تلقائياً من المواد الخام ونصف المصنّعة.
              </div>
            ) : (
              <div className="two compact-fields">
                <Field label="المخزون الجاهز (قطع)"><input type="number" min="0" value={ed.stock} onChange={set('stock')} /></Field>
                <Field label="حد التنبيه"><input type="number" min="0" value={ed.minStock} onChange={set('minStock')} /></Field>
              </div>
            )}
            <ProductImagesUploader
              images={normalizeProductImages(ed).images}
              onChange={(images) => setEd({ ...ed, images, img: images[0] || '' })}
            />

            <RecipeEditor
              recipe={ed.recipe || []}
              allowPreps={true}
              sellingPrice={Number(ed.price) || 0}
              title="وصفة المنتج ونسب المكونات"
              subtitle="أضف المواد الخام أو الخلطات نصف المصنّعة لحساب التكلفة الدقيقة والخصم التلقائي عند الطلب."
              onChange={(recipe) => setEd({ ...ed, recipe })}
            />

            <div className="actions" style={{ marginTop: 16 }}>
              <button className="btn btn-gold" type="submit">حفظ التغييرات</button>
              <button type="button" className="btn btn-ghost" onClick={() => setEd(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}

      {catEd && (
        <Modal title="التصنيفات" onClose={() => setCatEd(false)}>
          <div className="form">
            {db.categories.map((c) => (
              <div key={c.id} style={{ display: 'flex', gap: 8 }}>
                <input defaultValue={c.name} onBlur={(e) => api.categories.save({ ...c, name: e.target.value })} />
                <button className="btn btn-danger btn-sm" onClick={() => api.categories.remove(c.id)}>حذف</button>
              </div>
            ))}
            <button className="btn btn-ghost btn-sm" onClick={() => api.categories.save({ id: 'new', name: 'تصنيف جديد' })}>+ إضافة تصنيف</button>
          </div>
        </Modal>
      )}
    </>
  )
}

/* ---------------- Recipe Modal (تعديل مقادير الوصفة) ---------------- */
export function RecipeModal({ product, onClose }) {
  const { api, notify } = useStore()
  const [recipe, setRecipe] = useState(product.recipe || [])

  const handleSave = (e) => {
    e.preventDefault()
    api.products.save({ ...product, recipe })
    notify(`تم حفظ وتحديث مقادير وصفة ${product.name} بنجاح`)
    onClose()
  }

  return (
    <Modal title={`تعديل وصفة ومقادير: ${product.name}`} onClose={onClose}>
      <form className="form" onSubmit={handleSave}>
        <RecipeEditor
          recipe={recipe}
          allowPreps={true}
          sellingPrice={Number(product.price) || 0}
          title="مكونات الوصفة (خام ونصف مصنّع)"
          subtitle="عدّل المقادير أو الوحدات مباشرة، وستظهر التكلفة الإجمالية وتفاصيل كل مكون تلقائياً."
          onChange={setRecipe}
        />

        <div className="actions" style={{ marginTop: 18 }}>
          <button className="btn btn-gold" type="submit">حفظ التعديلات على الوصفة</button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  )
}
