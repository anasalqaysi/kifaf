import { useState } from 'react'
import { useStore } from '../store.jsx'
import { getMaxServings } from '../utils/inventory.js'
import { buildCostTree } from '../utils/costing.js'
import { formatAmount } from '../utils/pricing.js'
import { Modal, Field } from './AdminShared.jsx'
import { RecipeEditor } from './RecipeEditor.jsx'
import { CostBreakdown } from './CostBreakdown.jsx'

export function RecipesManager() {
  const { db, api, notify } = useStore()
  const [edRecipe, setEdRecipe] = useState(null)
  const [saving, setSaving] = useState(false)

  const ingredients = db.ingredients || []
  const preparations = db.preparations || []
  const recipes = db.recipes || []
  const products = db.products || []

  const blankRecipe = {
    name: '',
    size: '',
    notes: '',
    items: [],
  }

  const openDuplicate = (rec) => {
    setEdRecipe({
      name: rec.name,
      size: rec.size ? `${rec.size} (نسخة)` : '',
      notes: rec.notes || '',
      items: (rec.items || []).map((it) => ({ ...it })),
    })
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (saving || !edRecipe || !String(edRecipe.name || '').trim()) return
    setSaving(true)
    try {
      const res = await api.recipes.save({
        ...edRecipe,
        name: String(edRecipe.name).trim(),
        size: String(edRecipe.size || '').trim(),
        notes: String(edRecipe.notes || '').trim(),
        items: edRecipe.items || [],
      })
      if (res?.ok !== false) {
        notify(edRecipe.id ? `تم تحديث الوصفة: ${edRecipe.name}` : `تمت إضافة الوصفة: ${edRecipe.name}`)
        setEdRecipe(null)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = (rec, linkedCount) => {
    const msg = linkedCount > 0
      ? `هذه الوصفة مرتبطة بـ ${linkedCount} منتج في المنيو. هل تريد حذف "${rec.name}" وفك ارتباطها؟`
      : `حذف الوصفة "${rec.name}"؟`
    if (confirm(msg)) {
      api.recipes.remove(rec.id)
      notify(`تم حذف الوصفة: ${rec.name}`)
    }
  }

  const modalCost = edRecipe ? buildCostTree(edRecipe.items || [], { ingredients, preparations }).totalCost : 0
  const modalServings = edRecipe && (edRecipe.items || []).length > 0
    ? getMaxServings(edRecipe.items || [], ingredients, preparations).maxServings
    : null

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>
          أنشئ وصفاتك المستقلة بمقاساتها ومقاديرها الدقيقة، ثم اخترها عند إضافة أي منتج في المنيو. أي تعديل هنا ينعكس تلقائياً على جميع المنتجات المرتبطة.
        </p>
        <button className="btn btn-gold btn-sm" onClick={() => setEdRecipe(blankRecipe)}>
          + وصفة جديدة
        </button>
      </div>

      {recipes.length === 0 ? (
        <div className="panel empty">
          <div style={{ marginBottom: 12 }}>
            لا توجد وصفات في المكتبة بعد. أضف أول وصفة بمقاسها ومقاديرها (مثلاً: كيكة عسل — مقاس 6 إنش) ثم اربطها بمنتجاتك في المنيو.
          </div>
          <button className="btn btn-gold btn-sm" onClick={() => setEdRecipe(blankRecipe)}>
            + إضافة أول وصفة
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 18 }}>
          {recipes.map((rec) => {
            const items = rec.items || []
            const servingsInfo = items.length > 0
              ? getMaxServings(items, ingredients, preparations)
              : null
            const maxServ = servingsInfo ? servingsInfo.maxServings : null
            const limiting = servingsInfo ? servingsInfo.limitingIngredient : null
            const linkedProducts = products.filter((p) => String(p.recipeId || '') === String(rec.id))

            return (
              <div className="panel prep-card" key={rec.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <h3 style={{ fontSize: 18, margin: 0 }}>{rec.name}</h3>
                      {rec.size && <span className="pill s-جاهز">{rec.size}</span>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                      {linkedProducts.length > 0
                        ? `مرتبطة بـ ${linkedProducts.length} منتج: ${linkedProducts.map((p) => p.name).join('، ')}`
                        : 'جاهزة للربط مع المنتجات في صفحة المنيو'}
                    </div>
                  </div>
                  {maxServ !== null && (
                    <span className={maxServ > 0 ? 'tag-ok' : 'tag-err'}>
                      {maxServ > 0
                        ? `يكفي لـ ${maxServ} قطعة`
                        : limiting
                          ? `غير كافٍ (${limiting.name})`
                          : 'يكفي لـ 0 قطعة'}
                    </span>
                  )}
                </div>

                {rec.notes && (
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10, padding: '6px 10px', background: 'var(--card-2)', borderRadius: 8 }}>
                    {rec.notes}
                  </div>
                )}

                {items.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--muted)', padding: '8px 0' }}>
                    لم تُضف مقادير لهذه الوصفة بعد.
                  </div>
                ) : (
                  <CostBreakdown
                    recipe={items}
                    sellingPrice={0}
                    ingredients={ingredients}
                    preparations={preparations}
                  />
                )}

                <div className="actions" style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-gold btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => setEdRecipe({ ...rec, items: [...(rec.items || [])] })}
                  >
                    تعديل المقادير
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => openDuplicate(rec)}
                    title="إنشاء نسخة لمقاس أو حجم آخر"
                  >
                    نسخ لمقاس آخر
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => handleDelete(rec, linkedProducts.length)}
                  >
                    حذف
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {edRecipe && (
        <Modal
          title={edRecipe.id ? `تعديل الوصفة: ${edRecipe.name}` : 'إضافة وصفة جديدة'}
          onClose={() => !saving && setEdRecipe(null)}
        >
          <form className="form" onSubmit={handleSave}>
            <div className="two compact-fields">
              <Field label="اسم الوصفة">
                <input
                  required
                  placeholder="مثال: كيكة العسل، سبانش لاتيه"
                  value={edRecipe.name}
                  onChange={(e) => setEdRecipe((prev) => ({ ...prev, name: e.target.value }))}
                />
              </Field>
              <Field label="المقاس / الحجم (اختياري)">
                <input
                  placeholder="مثال: مقاس 6 إنش، وسط 12oz، قطعة"
                  value={edRecipe.size || ''}
                  onChange={(e) => setEdRecipe((prev) => ({ ...prev, size: e.target.value }))}
                />
              </Field>
            </div>

            <Field label="ملاحظات التحضير (اختياري)">
              <input
                placeholder="مثال: حرارة الفرن 180 لمدة 25 دقيقة"
                value={edRecipe.notes || ''}
                onChange={(e) => setEdRecipe((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </Field>

            <RecipeEditor
              recipe={edRecipe.items || []}
              allowPreps={true}
              sellingPrice={0}
              title="مقادير الوصفة (مواد خام ونصف مصنّعة)"
              subtitle="أضف المقادير الدقيقة؛ ستُحسب التكلفة تلقائياً وتُخصم من المخزون عند كل طلب مرتبط بهذه الوصفة."
              onChange={(items) => setEdRecipe((prev) => ({ ...prev, items }))}
            />

            <div className="cost-calc-preview">
              <div>
                <span>التكلفة التقديرية للوصفة:</span>{' '}
                <strong style={{ color: 'var(--gold-2)' }}>{formatAmount(modalCost)} ريال</strong>
              </div>
              {modalServings !== null && (
                <div>
                  <span>المخزون الحالي يكفي لـ:</span>{' '}
                  <strong>{modalServings} قطعة</strong>
                </div>
              )}
            </div>

            <div className="actions" style={{ marginTop: 16 }}>
              <button className="btn btn-gold" type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ الوصفة'}</button>
              <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => setEdRecipe(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
