import { useState } from 'react'
import { useStore, money } from '../store.jsx'
import { getMaxServings } from '../utils/inventory.js'
import { buildCostTree } from '../utils/costing.js'
import { normalizeProductImages } from '../utils/imageUpload.js'
import { formatAmount } from '../utils/pricing.js'
import {
  resolveProductRecipe,
  findLinkedRecipe,
  getEffectiveProductPrice,
} from '../utils/productHelpers.js'
import { ResponsiveTable } from '../components/ResponsiveTable.jsx'
import { NumInput } from '../components/NumInput.jsx'
import { Modal, Field, Head, Switch } from './AdminShared.jsx'
import { CostBreakdown } from './CostBreakdown.jsx'
import { ProductImagesUploader } from './ProductImagesUploader.jsx'
import { ProductAddonsEditor } from './ProductAddonsEditor.jsx'

export function Products() {
  const { db, api, notify } = useStore()
  const [ed, setEd] = useState(null)
  const [catEd, setCatEd] = useState(false)
  const [saving, setSaving] = useState(false)

  const ingredients = db.ingredients || []
  const preparations = db.preparations || []
  const recipes = db.recipes || []

  const blank = {
    name: '',
    desc: '',
    price: '',
    discountType: 'none',
    discountValue: 0,
    cat: db.categories[0]?.id,
    img: '',
    images: [],
    stock: 20,
    minStock: 5,
    active: true,
    recipeId: '',
    recipe: [],
    addons: [],
    leadTimeHours: 0,
  }

  const set = (k) => (e) =>
    setEd({ ...ed, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value })

  const handleRecipeSelect = (recipeId) => {
    const chosen = recipes.find((r) => String(r.id) === String(recipeId))
    setEd((prev) => {
      const autoName =
        !prev.name && chosen
          ? (chosen.size ? `${chosen.name} — ${chosen.size}` : chosen.name)
          : prev.name
      return {
        ...prev,
        recipeId: recipeId || '',
        recipe: recipeId ? [] : prev.recipe,
        name: autoName,
      }
    })
  }

  const edResolvedRecipe = ed ? resolveProductRecipe(ed, recipes) : []
  const edHasRecipe = edResolvedRecipe.length > 0
  const edPricing = ed ? getEffectiveProductPrice(ed) : null

  return (
    <>
      <Head title="المنتجات والمنيو">
        <button className="btn btn-ghost btn-sm" onClick={() => setCatEd(true)}>التصنيفات</button>
        <button className="btn btn-gold btn-sm" onClick={() => setEd(blank)}>+ منتج جديد</button>
      </Head>
      <div className="panel tbl-wrap"><ResponsiveTable className="products-table">
        <thead>
          <tr>
            <th>الصورة</th>
            <th>الاسم</th>
            <th>التصنيف</th>
            <th>السعر والخصم</th>
            <th>الوصفة والتكلفة</th>
            <th>المخزون</th>
            <th>ظاهر</th>
            <th>الإجراءات</th>
          </tr>
        </thead>
        <tbody>
          {db.products.map((p) => {
            const recipeItems = resolveProductRecipe(p, recipes)
            const linkedRecipe = findLinkedRecipe(p, recipes)
            const hasRecipe = recipeItems.length > 0
            const pricing = getEffectiveProductPrice(p)
            const possible = hasRecipe ? getMaxServings(recipeItems, ingredients, preparations).maxServings : null
            const costInfo = hasRecipe ? buildCostTree(recipeItems, { ingredients, preparations }) : null
            const margin =
              costInfo && pricing.finalPrice > 0
                ? Math.round(((pricing.finalPrice - costInfo.totalCost) / pricing.finalPrice) * 100)
                : null
            const { images, img } = normalizeProductImages(p)
            const addonsCount = Array.isArray(p.addons) ? p.addons.length : 0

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
                  {p.desc && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.desc}</div>}
                  {addonsCount > 0 && (
                    <span className="pill s-جاهز" style={{ marginTop: 4, fontSize: 11 }}>
                      +{addonsCount} إضافات للعميل
                    </span>
                  )}
                </td>
                <td>{db.categories.find((c) => c.id === p.cat)?.name}</td>
                <td>
                  {pricing.hasDiscount ? (
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--gold-2)' }}>{money(pricing.finalPrice)}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted)', textDecoration: 'line-through' }}>
                        {money(pricing.basePrice)}
                      </div>
                      <span className="tag-ok" style={{ fontSize: 11 }}>خصم {pricing.discountPercent}%</span>
                    </div>
                  ) : (
                    money(pricing.basePrice)
                  )}
                </td>
                <td>
                  {!hasRecipe ? (
                    <span style={{ color: 'var(--muted)', fontSize: 12 }}>منتج جاهز (بدون وصفة)</span>
                  ) : (
                    <div>
                      <span className="tag-ok">
                        {linkedRecipe
                          ? `${linkedRecipe.name}${linkedRecipe.size ? ` (${linkedRecipe.size})` : ''}`
                          : `${recipeItems.length} مكونات`}
                      </span>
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
                <td className="actions">
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => setEd({
                      discountType: 'none',
                      discountValue: 0,
                      recipeId: '',
                      addons: [],
                      ...p,
                    })}
                  >
                    تعديل
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => confirm('حذف المنتج؟') && api.products.remove(p.id)}
                  >
                    حذف
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </ResponsiveTable></div>

      {ed && (
        <Modal title={ed.id ? `تعديل: ${ed.name}` : 'إضافة منتج جديد للمنيو'} onClose={() => !saving && setEd(null)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              if (saving) return
              const numericPrice = Number(ed.price)
              if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
                notify('يجب أن يكون سعر المنتج أكبر من 0 ريال')
                return
              }
              const finalPricing = getEffectiveProductPrice(ed)
              if (finalPricing.finalPrice <= 0) {
                notify('يجب أن يكون السعر النهائي بعد الخصم أكبر من 0 ريال')
                return
              }
              setSaving(true)
              try {
                const res = await api.products.save(ed)
                if (res?.ok !== false) setEd(null)
              } finally {
                setSaving(false)
              }
            }}
          >
            {/* الخطوة 1: اختيار الوصفة من مكتبة الوصفات */}
            <Field label="الوصفة المرتبطة (من قسم الوصفات والتكاليف)">
              <select
                value={ed.recipeId || ''}
                onChange={(e) => handleRecipeSelect(e.target.value)}
              >
                <option value="">بدون وصفة (منتج جاهز يُدار بالكمية)</option>
                {recipes.map((r) => {
                  const cost = buildCostTree(r.items || [], { ingredients, preparations }).totalCost
                  return (
                    <option key={r.id} value={r.id}>
                      {r.name}{r.size ? ` — ${r.size}` : ''} (التكلفة: {formatAmount(cost)} ريال)
                    </option>
                  )
                })}
              </select>
            </Field>

            {recipes.length === 0 && (
              <div style={{ fontSize: 12, color: 'var(--muted)', background: 'var(--card-2)', padding: '8px 12px', borderRadius: 10, border: '1px dashed var(--line)' }}>
                تلميح: يمكنك إنشاء وصفاتك أولاً من <strong>المخزون ← الوصفات والتكاليف</strong> ثم اختيارها هنا مباشرة.
              </div>
            )}

            <Field label="اسم المنتج للعميل">
              <input required placeholder="مثال: كيكة العسل الكلاسيكية (6 إنش)" value={ed.name} onChange={set('name')} />
            </Field>
            <Field label="الوصف">
              <textarea rows="2" placeholder="وصف مختصر يظهر للعميل في المنيو..." value={ed.desc} onChange={set('desc')} />
            </Field>

            {/* السعر والتصنيف والخصم */}
            <div className="two compact-fields">
              <Field label="السعر الأصلي (ريال)">
                <NumInput min="0.5" step="0.5" required value={ed.price} onChange={set('price')} />
              </Field>
              <Field label="التصنيف">
                <select value={ed.cat} onChange={set('cat')}>
                  {db.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
            </div>

            <Field label="مدة الطلب المسبق (بالساعات — اتركها 0 للطلب الفوري مثل القهوة)">
              <NumInput min="0" step="1" value={ed.leadTimeHours ?? 0} onChange={set('leadTimeHours')} />
              <small style={{ display: 'block', marginTop: 4, fontSize: 12, color: 'var(--muted)' }}>
                مثال: 0 للتجهيز الفوري، 4 للحلا الذي يتطلب طلباً مسبقاً قبل 4 ساعات على الأقل.
              </small>
            </Field>

            <div className="two compact-fields">
              <Field label="الخصم على المنتج (اختياري)">
                <select
                  value={ed.discountType || 'none'}
                  onChange={(e) => setEd({ ...ed, discountType: e.target.value, discountValue: e.target.value === 'none' ? 0 : (ed.discountValue || 0) })}
                >
                  <option value="none">بدون خصم</option>
                  <option value="percent">نسبة مئوية (%)</option>
                  <option value="fixed">مبلغ ثابت (ريال)</option>
                </select>
              </Field>
              {ed.discountType && ed.discountType !== 'none' && (
                <Field label={ed.discountType === 'percent' ? 'نسبة الخصم (%)' : 'قيمة الخصم (ريال)'}>
                  <NumInput
                    min="0"
                    max={ed.discountType === 'percent' ? 100 : undefined}
                    step="0.5"
                    value={ed.discountValue ?? 0}
                    onChange={set('discountValue')}
                  />
                </Field>
              )}
            </div>

            {edPricing?.hasDiscount && (
              <div className="cost-calc-preview">
                <span>السعر النهائي للعميل بعد الخصم:</span>
                <strong style={{ color: 'var(--gold-2)' }}>
                  {formatAmount(edPricing.finalPrice)} ريال (توفير {edPricing.discountPercent}%)
                </strong>
              </div>
            )}

            {/* المخزون أو معاينة التكلفة للوصفة */}
            {edHasRecipe ? (
              <div style={{ marginTop: 6 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>
                  التوفر والتكلفة يُحسبان حياً من الوصفة المختارة (أي تعديل في الوصفة يتحدّث هنا تلقائياً):
                </div>
                <CostBreakdown
                  recipe={edResolvedRecipe}
                  sellingPrice={edPricing ? edPricing.finalPrice : Number(ed.price) || 0}
                  ingredients={ingredients}
                  preparations={preparations}
                />
              </div>
            ) : (
              <div className="two compact-fields">
                <Field label="المخزون الجاهز (قطع)">
                  <NumInput min="0" step="1" value={ed.stock} onChange={set('stock')} />
                </Field>
                <Field label="حد التنبيه">
                  <NumInput min="0" step="1" value={ed.minStock} onChange={set('minStock')} />
                </Field>
              </div>
            )}

            <ProductImagesUploader
              images={normalizeProductImages(ed).images}
              onChange={(images) => setEd({ ...ed, images, img: images[0] || '' })}
            />

            {/* لستة إضافات العميل */}
            <ProductAddonsEditor
              addons={ed.addons || []}
              onChange={(addons) => setEd({ ...ed, addons })}
            />

            <div className="actions" style={{ marginTop: 16 }}>
              <button className="btn btn-gold" type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ المنتج'}</button>
              <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => setEd(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}

      {catEd && (
        <Modal title="التصنيفات" onClose={() => setCatEd(false)}>
          <div className="form">
            {db.categories.map((c) => (
              <div key={c.id} style={{ display: 'flex', gap: 8 }}>
                <input defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== c.name && api.categories.save({ ...c, name: e.target.value.trim() })} />
                <button className="btn btn-danger btn-sm" onClick={() => confirm(`حذف التصنيف «${c.name}»؟`) && api.categories.remove(c.id)}>حذف</button>
              </div>
            ))}
            <button className="btn btn-ghost btn-sm" onClick={() => api.categories.save({ name: 'تصنيف جديد' })}>+ إضافة تصنيف</button>
          </div>
        </Modal>
      )}
    </>
  )
}
