import { useState } from 'react'
import { useStore, money } from '../store.jsx'
import { getMaxServings } from '../utils/inventory.js'
import { I } from '../components/icons.jsx'
import { ResponsiveTable } from '../components/ResponsiveTable.jsx'
import { Modal, Field, Head, Switch } from './AdminShared.jsx'

export function Products() {
  const { db, api } = useStore()
  const [ed, setEd] = useState(null)
  const [catEd, setCatEd] = useState(false)
  const [newIngId, setNewIngId] = useState('')
  const [newIngAmount, setNewIngAmount] = useState('')

  const blank = {
    name: '', desc: '', price: 0, cat: db.categories[0]?.id, img: '/img/hot.jpg', stock: 20, minStock: 5, active: true,
    recipe: [],
  }

  const set = (k) => (e) => setEd({ ...ed, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value })

  const addIngredientToRecipe = () => {
    if (!newIngId || !newIngAmount || Number(newIngAmount) <= 0) return
    const current = ed.recipe || []
    if (current.some((r) => r.ingredientId === newIngId)) return
    setEd({
      ...ed,
      recipe: [...current, { ingredientId: newIngId, amount: Number(newIngAmount) }],
    })
    setNewIngId('')
    setNewIngAmount('')
  }

  const removeIngredientFromRecipe = (id) => {
    setEd({
      ...ed,
      recipe: (ed.recipe || []).filter((r) => r.ingredientId !== id),
    })
  }

  const updateRecipeAmount = (id, amount) => {
    setEd({
      ...ed,
      recipe: (ed.recipe || []).map((r) => (r.ingredientId === id ? { ...r, amount: Number(amount) } : r)),
    })
  }

  // المكونات المتبقية التي يمكن إضافتها
  const availableIngs = (db.ingredients || []).filter((i) => !(ed?.recipe || []).some((r) => r.ingredientId === i.id))

  // الحد الأقصى للمنتج بناءً على الوصفة
  const maxPossible = ed?.recipe?.length ? getMaxServings(ed.recipe, db.ingredients || []).maxServings : null

  return (
    <>
      <Head title="المنتجات والمنيو">
        <button className="btn btn-ghost btn-sm" onClick={() => setCatEd(true)}>التصنيفات</button>
        <button className="btn btn-gold btn-sm" onClick={() => setEd(blank)}>+ منتج جديد</button>
      </Head>
      <div className="panel tbl-wrap"><ResponsiveTable className="products-table">
        <thead><tr><th>الصورة</th><th>الاسم</th><th>التصنيف</th><th>السعر</th><th>المكونات (الوصفة)</th><th>المخزون الجاهز</th><th>ظاهر</th><th>الإجراءات</th></tr></thead>
        <tbody>{db.products.map((p) => {
          const recipeItems = p.recipe || []
          const possible = recipeItems.length > 0 ? getMaxServings(recipeItems, db.ingredients || []).maxServings : null
          return (
            <tr key={p.id}>
              <td><img className="thumb" src={p.img} alt="" /></td>
              <td>
                <div style={{ fontWeight: 600 }}>{p.name}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.desc}</div>
              </td>
              <td>{db.categories.find((c) => c.id === p.cat)?.name}</td>
              <td>{money(p.price)}</td>
              <td>
                {recipeItems.length === 0 ? <span style={{ color: 'var(--muted)', fontSize: 12 }}>بدون وصفة</span> : (
                  <div>
                    <span className="tag-ok">{recipeItems.length} مكونات</span>
                    {possible !== null && (
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                        يكفي لتحضير: <strong style={{ color: 'var(--gold-2)' }}>{possible}</strong> قطعة
                      </div>
                    )}
                  </div>
                )}
              </td>
              <td>{p.stock}</td>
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
            <div className="two compact-fields">
              <Field label="المخزون الجاهز (قطع)"><input type="number" min="0" value={ed.stock} onChange={set('stock')} /></Field>
              <Field label="حد التنبيه"><input type="number" min="0" value={ed.minStock} onChange={set('minStock')} /></Field>
            </div>
            <Field label="رابط الصورة"><input value={ed.img} onChange={set('img')} /></Field>

            {/* قسم وصفة ومكونات المنتج */}
            <div className="recipe-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--gold-2)' }}>
                  {I.scale} وصفة المنتج ونسب المكونات (المخزون الخام)
                </h4>
                {maxPossible !== null && (
                  <span className="tag-ok">
                    يكفي المخزون الحالي لتحضير: {maxPossible} قطعة
                  </span>
                )}
              </div>
              <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 10px' }}>
                حدد كم جرام/مل/حبة ينقص من كل مادة خام (سكر، طحين، زبدة...) عند تحضير أو بيع قطعة واحدة من هذا المنتج.
              </p>

              {(ed.recipe || []).length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--muted)', padding: '8px 0' }}>لا توجد مكونات مضافة للوصفة بعد.</div>
              ) : (
                <div className="recipe-list">
                  {ed.recipe.map((item) => {
                    const ing = (db.ingredients || []).find((i) => i.id === item.ingredientId)
                    return (
                      <div className="recipe-row" key={item.ingredientId}>
                        <div>
                          <strong style={{ fontSize: 14 }}>{ing?.name || 'مكون غير معروف'}</strong>
                          <div style={{ fontSize: 12, color: 'var(--muted)' }}>المتوفر بالمخزون: {ing?.stock || 0} {ing?.unit}</div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <input
                            type="number"
                            min="0.1"
                            step="any"
                            style={{ width: 85, padding: '6px 8px' }}
                            value={item.amount}
                            onChange={(e) => updateRecipeAmount(item.ingredientId, e.target.value)}
                          />
                          <span style={{ fontSize: 13, color: 'var(--muted)' }}>{ing?.unit || 'جرام'}</span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          style={{ padding: '4px 10px' }}
                          onClick={() => removeIngredientFromRecipe(item.ingredientId)}
                        >
                          ✕
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* إضافة مكون جديد للوصفة */}
              {availableIngs.length > 0 && (
                <div className="recipe-add-box">
                  <div>
                    <label style={{ fontSize: 12 }}>اختر مادة خام</label>
                    <select value={newIngId} onChange={(e) => setNewIngId(e.target.value)}>
                      <option value="">-- اختر مادة خام من المخزون --</option>
                      {availableIngs.map((i) => (
                        <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12 }}>الكمية للقطعة</label>
                    <input
                      type="number"
                      min="0.1"
                      step="any"
                      placeholder="مثلاً: 30"
                      value={newIngAmount}
                      onChange={(e) => setNewIngAmount(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={!newIngId || !newIngAmount}
                    onClick={addIngredientToRecipe}
                  >
                    + إضافة للوصفة
                  </button>
                </div>
              )}
            </div>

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
  const { db, api, notify } = useStore()
  const [recipe, setRecipe] = useState(product.recipe || [])
  const [newIngId, setNewIngId] = useState('')
  const [newIngAmount, setNewIngAmount] = useState('')

  const availableIngs = (db.ingredients || []).filter((i) => !recipe.some((r) => r.ingredientId === i.id))

  const handleSave = (e) => {
    e.preventDefault()
    api.products.save({ ...product, recipe })
    notify(`تم حفظ وتحديث مقادير وصفة ${product.name} بنجاح`)
    onClose()
  }

  const updateAmount = (id, amount) => {
    setRecipe(recipe.map((r) => (r.ingredientId === id ? { ...r, amount: Number(amount) || 0 } : r)))
  }

  const removeIng = (id) => {
    setRecipe(recipe.filter((r) => r.ingredientId !== id))
  }

  const addIng = () => {
    if (!newIngId || !newIngAmount || Number(newIngAmount) <= 0) return
    setRecipe([...recipe, { ingredientId: newIngId, amount: Number(newIngAmount) }])
    setNewIngId('')
    setNewIngAmount('')
  }

  return (
    <Modal title={`تعديل وصفة ومقادير: ${product.name}`} onClose={onClose}>
      <form className="form" onSubmit={handleSave}>
        <p style={{ fontSize: 13, color: 'var(--muted)' }}>
          عدّل مقدار أي مكوّن للقطعة الواحدة مباشرة (مثلاً: تغيير 12 جرام إلى 13 جرام)، وسيتم تحديث الحسابات ونسب الخصم فوراً في النظام.
        </p>

        <div className="recipe-list">
          {recipe.map((item) => {
            const ing = (db.ingredients || []).find((i) => i.id === item.ingredientId)
            return (
              <div className="recipe-row" key={item.ingredientId}>
                <div>
                  <strong style={{ fontSize: 14 }}>{ing?.name || 'مكون غير معروف'}</strong>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>المخزون المتوفر: {ing?.stock || 0} {ing?.unit}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    required
                    style={{ width: 90, padding: '6px 8px', fontWeight: 600, color: 'var(--gold-2)' }}
                    value={item.amount}
                    onChange={(e) => updateAmount(item.ingredientId, e.target.value)}
                  />
                  <span style={{ fontSize: 13, color: 'var(--muted)' }}>{ing?.unit || 'جرام'}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  style={{ padding: '4px 10px' }}
                  onClick={() => removeIng(item.ingredientId)}
                  title="حذف هذا المكون من الوصفة"
                >
                  ✕
                </button>
              </div>
            )
          })}
        </div>

        {availableIngs.length > 0 && (
          <div className="recipe-add-box">
            <div>
              <label style={{ fontSize: 12 }}>إضافة مادة خام جديدة</label>
              <select value={newIngId} onChange={(e) => setNewIngId(e.target.value)}>
                <option value="">-- اختر مادة خام من المخزون --</option>
                {availableIngs.map((i) => (
                  <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12 }}>الكمية للقطعة</label>
              <input
                type="number"
                min="0.1"
                step="any"
                placeholder="مثلاً: 13"
                value={newIngAmount}
                onChange={(e) => setNewIngAmount(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={!newIngId || !newIngAmount}
              onClick={addIng}
            >
              + إضافة
            </button>
          </div>
        )}

        <div className="actions" style={{ marginTop: 18 }}>
          <button className="btn btn-gold" type="submit">حفظ التعديلات على الوصفة</button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  )
}
