import { useState, useMemo, useEffect, useRef } from 'react'
import { NavLink, Navigate, Routes, Route, Link, useNavigate } from 'react-router-dom'
import { useStore, money, STATUSES, RES_STATUSES, playOrderChime, unlockAudio } from './store.jsx'
import { calculateRecipeConsumption, getMaxServings } from './inventory.js'
import { I } from './icons.jsx'
import { Logo } from './Layout.jsx'
import { DeliveryMap } from './DeliveryMap.jsx'
import { DEFAULT_DELIVERY_ZONES, DEFAULT_BRANCH_COORDS } from './deliveryZones.js'

const pill = (s) => <span className={`pill s-${s.split(' ')[0]}`}>{s}</span>
const fmt = (t) => new Date(t).toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' })

function Modal({ title, onClose, children }) {
  return (
    <div className="modal" onClick={onClose}>
      <div className="box" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  )
}
const Switch = ({ on, onChange }) => <button type="button" className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} role="switch" aria-checked={on} />
const Field = ({ label, children }) => <div><label>{label}</label>{children}</div>

function Head({ title, children }) {
  return <div className="atop"><h1>{title}</h1><div className="actions">{children}</div></div>
}

/* ---------------- Dashboard ---------------- */
function Dashboard() {
  const { db } = useStore()
  const done = db.orders.filter((o) => o.status !== 'ملغي')
  const today = new Date().toDateString()
  const todays = done.filter((o) => new Date(o.createdAt).toDateString() === today)
  const days = [...Array(7)].map((_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (6 - i))
    const sum = done.filter((o) => new Date(o.createdAt).toDateString() === d.toDateString()).reduce((s, o) => s + o.total, 0)
    return { l: d.toLocaleDateString('ar-SA', { weekday: 'short' }), v: sum }
  })
  const max = Math.max(...days.map((d) => d.v), 1)

  // تنبيهات المخزون تشمل المواد الخام (سكر، طحين...) والمنتجات
  const lowIngs = (db.ingredients || []).filter((i) => (Number(i.stock) || 0) <= (Number(i.minStock) || 0))
  const lowProds = db.products.filter((p) => p.stock <= p.minStock)
  const totalLow = lowIngs.length + lowProds.length

  const sold = {}
  done.forEach((o) => o.items.forEach((i) => { sold[i.name] = (sold[i.name] || 0) + i.qty }))
  const top = Object.entries(sold).sort((a, b) => b[1] - a[1]).slice(0, 5)

  return (
    <>
      <Head title="لوحة المعلومات" />
      <div className="stats">
        <div className="stat"><span>مبيعات اليوم</span><b>{money(todays.reduce((s, o) => s + o.total, 0))}</b></div>
        <div className="stat"><span>طلبات اليوم</span><b>{todays.length}</b></div>
        <div className="stat"><span>العملاء</span><b>{db.customers.filter((c) => c.role === 'customer').length}</b></div>
        <div className={`stat ${totalLow > 0 ? 'warn' : ''}`}><span>تنبيهات المخزون</span><b>{totalLow}</b></div>
      </div>
      <div className="cols">
        <div className="panel"><h3>مبيعات آخر 7 أيام</h3>
          <div className="chart">{days.map((d) => <div className="col" key={d.l}><span>{d.v ? Math.round(d.v) : ''}</span><i style={{ height: `${(d.v / max) * 100}%` }} /><span>{d.l}</span></div>)}</div>
        </div>
        <div className="panel">
          <h3>مواد خام ومخزون منخفض ({totalLow})</h3>
          {totalLow === 0 ? <div className="empty">كل المواد الخام والمنتجات متوفرة ✓</div> : (
            <div style={{ display: 'grid', gap: 10 }}>
              {lowIngs.map((ing) => (
                <div className="stock-row" key={ing.id}>
                  <div>
                    <span style={{ fontWeight: 600 }}>{ing.name} (مادة خام)</span>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>حد التنبيه: {ing.minStock} {ing.unit}</div>
                    <div className="bar low"><i style={{ width: `${Math.min(100, (ing.stock / (ing.minStock || 1)) * 100)}%` }} /></div>
                  </div>
                  <b style={{ color: 'var(--amber)', textAlign: 'left' }}>{ing.stock} {ing.unit}</b>
                </div>
              ))}
              {lowProds.map((p) => (
                <div className="stock-row" key={p.id}>
                  <div>
                    <span>{p.name} (منتج جاهز)</span>
                    <div className="bar low"><i style={{ width: `${Math.min(100, (p.stock / (p.minStock || 1)) * 100)}%` }} /></div>
                  </div>
                  <b style={{ color: 'var(--amber)', textAlign: 'left' }}>{p.stock} قطعة</b>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="cols">
        <div className="panel"><h3>آخر الطلبات</h3>
          {db.orders.length === 0 ? <div className="empty">لا توجد طلبات بعد. جرّب إنشاء طلب من واجهة الزبون.</div> : (
            <div className="tbl-wrap"><table><thead><tr><th>#</th><th>العميل</th><th>المبلغ</th><th>الحالة</th></tr></thead>
              <tbody>{db.orders.slice(0, 6).map((o) => <tr key={o.id}><td>{o.no}</td><td>{o.name}</td><td>{money(o.total)}</td><td>{pill(o.status)}</td></tr>)}</tbody></table></div>
          )}
        </div>
        <div className="panel"><h3>الأكثر مبيعاً</h3>
          {top.length === 0 ? <div className="empty">—</div> : top.map(([n, q]) => <div className="stock-row" key={n}><span>{n}</span><b style={{ color: 'var(--gold-2)' }}>{q}</b></div>)}
        </div>
      </div>
    </>
  )
}

/* ---------------- Products ---------------- */
function Products() {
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
      <div className="panel tbl-wrap"><table>
        <thead><tr><th></th><th>الاسم</th><th>التصنيف</th><th>السعر</th><th>المكونات (الوصفة)</th><th>المخزون الجاهز</th><th>ظاهر</th><th></th></tr></thead>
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
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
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
      </table></div>

      {ed && (
        <Modal title={ed.id ? `تعديل: ${ed.name}` : 'منتج جديد'} onClose={() => setEd(null)}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); api.products.save(ed); setEd(null) }}>
            <Field label="الاسم"><input required value={ed.name} onChange={set('name')} /></Field>
            <Field label="الوصف"><textarea rows="2" value={ed.desc} onChange={set('desc')} /></Field>
            <div className="two">
              <Field label="السعر بالريال السعودي"><input type="number" min="0" step="0.5" required value={ed.price} onChange={set('price')} /></Field>
              <Field label="التصنيف"><select value={ed.cat} onChange={set('cat')}>{db.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            </div>
            <div className="two">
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
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>المتوفر بالمخزون: {ing?.stock || 0} {ing?.unit}</div>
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
function RecipeModal({ product, onClose }) {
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
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>المخزون المتوفر: {ing?.stock || 0} {ing?.unit}</div>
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

/* ---------------- Advanced Inventory ---------------- */
function Inventory() {
  const { db, api, produceProductBatch, consumeIngredientsDirectly } = useStore()
  const [tab, setTab] = useState('calculator') // 'calculator' | 'ingredients' | 'recipes' | 'finished'
  const [edIng, setEdIng] = useState(null)
  const [recipeEditingProd, setRecipeEditingProd] = useState(null)

  // حالة الحاسبة التفاعلية
  const [selectedProdId, setSelectedProdId] = useState(db.products[0]?.id || '')
  const [simQty, setSimQty] = useState(1)

  const selectedProd = db.products.find((p) => p.id === selectedProdId) || db.products[0]
  const simConsumption = useMemo(() => {
    if (!selectedProd) return null
    return calculateRecipeConsumption(selectedProd.recipe || [], simQty, db.ingredients || [])
  }, [selectedProd, simQty, db.ingredients])

  const maxServingsInfo = useMemo(() => {
    if (!selectedProd) return { maxServings: 0, limitingIngredient: null }
    return getMaxServings(selectedProd.recipe || [], db.ingredients || [])
  }, [selectedProd, db.ingredients])

  const blankIng = {
    name: '',
    unit: 'جرام',
    stock: 1000,
    minStock: 200,
    costPerUnit: 0.01,
  }

  const setIng = (k) => (e) => setEdIng({ ...edIng, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value })

  return (
    <>
      <Head title="إدارة المخزون والمواد الخام">
        {tab === 'ingredients' && (
          <button className="btn btn-gold btn-sm" onClick={() => setEdIng(blankIng)}>+ مادة خام جديدة</button>
        )}
      </Head>

      {/* شريط التبويبات الفرعية */}
      <div className="sub-tabs">
        {[
          ['calculator', 'حاسبة استهلاك الوصفة والمخزون'],
          ['ingredients', 'المواد الخام بالمخزون (سكر، طحين...)'],
          ['recipes', 'دليل وصفات الأصناف'],
          ['finished', 'المنتجات الجاهزة'],
        ].map(([k, label]) => (
          <button
            key={k}
            className={`chip ${tab === k ? 'on' : ''}`}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* التبويب 1: المواد الخام بالمخزون */}
      {tab === 'ingredients' && (
        <div className="panel tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>المادة الخام</th>
                <th>الوحدة</th>
                <th>المخزون الحالي</th>
                <th>حد التنبيه</th>
                <th>الحالة</th>
                <th>تعديل سريع</th>
                <th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {(db.ingredients || []).map((ing) => {
                const stock = Number(ing.stock) || 0
                const min = Number(ing.minStock) || 0
                const isOut = stock <= 0
                const isLow = stock <= min

                return (
                  <tr key={ing.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{ing.name}</div>
                    </td>
                    <td><span className="pill s-جاهز">{ing.unit}</span></td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          style={{ width: 100 }}
                          value={ing.stock}
                          onChange={(e) => api.ingredients.save({ ...ing, stock: Math.max(0, Number(e.target.value)) })}
                        />
                        <span style={{ fontSize: 13, color: 'var(--muted)' }}>{ing.unit}</span>
                      </div>
                    </td>
                    <td>{ing.minStock} {ing.unit}</td>
                    <td>
                      {isOut ? (
                        <span className="tag-err">نفد المخزون</span>
                      ) : isLow ? (
                        <span className="tag-warn">مخزون منخفض</span>
                      ) : (
                        <span className="tag-ok">متوفر ✓</span>
                      )}
                    </td>
                    <td>
                      <div className="quick-qty-btns">
                        {ing.unit === 'حبة' ? (
                          <>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, 6)}>+6</button>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, 12)}>+12</button>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, 24)}>+24</button>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, -6)}>−</button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, 100)}>+100</button>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, 500)}>+500</button>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, 1000)}>+1كجم</button>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, -100)}>−</button>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => setEdIng(ing)}>تعديل</button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => confirm(`حذف المادة الخام ${ing.name}؟`) && api.ingredients.remove(ing.id)}
                      >
                        حذف
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* التبويب 2: حاسبة استهلاك الوصفة ونسب المكونات المحددة */}
      {tab === 'calculator' && (
        <div className="calc-panel">
          <div className="calc-header">
            <div>
              <h2 style={{ fontSize: 22, color: 'var(--gold-2)' }}>
                {I.scale} حاسبة نسب الاستهلاك وخصم المخزون
              </h2>
              <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 4 }}>
                حدد الصنف والكمية لترى بالضبط كم سينقص من السكر، الطحين، الخميرة، والزبدة... والمتبقي بالمخزون.
              </p>
            </div>
            {selectedProd && (
              <button
                type="button"
                className="btn btn-gold btn-sm"
                onClick={() => setRecipeEditingProd(selectedProd)}
              >
                ⚙ تعديل مقادير هذه الوصفة
              </button>
            )}
          </div>

          <div className="calc-controls">
            <div>
              <label>اختر المنتج / الصنف</label>
              <select
                value={selectedProdId}
                onChange={(e) => setSelectedProdId(e.target.value)}
              >
                {db.products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.price} ريال)</option>
                ))}
              </select>
            </div>
            <div>
              <label>الكمية المراد حساب استهلاكها (قطع)</label>
              <input
                type="number"
                min="1"
                step="1"
                value={simQty}
                onChange={(e) => setSimQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
              />
            </div>
            <div>
              <label>اختصارات سريعة</label>
              <div className="quick-qty-btns">
                {[1, 2, 5, 10, 20, 50].map((n) => (
                  <button
                    key={n}
                    type="button"
                    style={{ fontWeight: simQty === n ? 700 : 400, borderColor: simQty === n ? 'var(--gold)' : 'var(--line)' }}
                    onClick={() => setSimQty(n)}
                  >
                    {n} قطعة
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* بطاقات الإحصائيات الحية */}
          {selectedProd && (
            <>
              <div className="calc-metrics">
                <div className="metric-box">
                  <span>المنتج المحدد</span>
                  <b style={{ fontSize: 20 }}>{selectedProd.name}</b>
                </div>
                <div className={`metric-box ${simConsumption?.isAllSufficient ? 'success' : 'danger'}`}>
                  <span>حالة المخزون لـ {simQty} قطعة</span>
                  <b style={{ fontSize: 20 }}>
                    {simConsumption?.isAllSufficient ? 'المخزون كافٍ بالكامل ✓' : 'يوجد نقص في المواد الخام ⚠'}
                  </b>
                </div>
                <div className="metric-box">
                  <span>أقصى عدد يمكن تحضيره حالياً</span>
                  <b>{maxServingsInfo.maxServings} قطعة</b>
                </div>
                {maxServingsInfo.limitingIngredient && (
                  <div className="metric-box">
                    <span>المكون الحرج المحدد للإنتاج</span>
                    <b style={{ fontSize: 17, color: 'var(--amber)' }}>
                      {maxServingsInfo.limitingIngredient.name}
                    </b>
                  </div>
                )}
              </div>

              {/* جدول تفاصيل الاستهلاك للمكونات */}
              {(!selectedProd.recipe || selectedProd.recipe.length === 0) ? (
                <div className="empty">
                  هذا المنتج ليس له وصفة مكونات محددة بعد.
                  <br />
                  <button className="btn btn-gold btn-sm" style={{ marginTop: 12 }} onClick={() => setRecipeEditingProd(selectedProd)}>
                    إضافة وصفة ومقادير لهذا المنتج الآن
                  </button>
                </div>
              ) : (
                <>
                  <h3 style={{ fontSize: 17, marginBottom: 12 }}>تفاصيل استهلاك المكونات بالجرام والوحدة:</h3>

                  <div className="tbl-wrap" style={{ marginBottom: 20 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>المكون (المادة الخام)</th>
                          <th>المقدار للقطعة الواحدة (النسبة)</th>
                          <th>إجمالي الكمية المطلوب خصمها</th>
                          <th>المخزون المتوفر حالياً</th>
                          <th>المخزون بعد الخصم</th>
                          <th>حالة الكفاية</th>
                        </tr>
                      </thead>
                      <tbody>
                        {simConsumption?.items.map((item) => (
                          <tr key={item.ingredientId} style={{ background: item.isSufficient ? 'transparent' : 'rgba(180, 53, 42, 0.06)' }}>
                            <td>
                              <strong style={{ fontSize: 15 }}>{item.name}</strong>
                            </td>
                            <td>
                              <span style={{ color: 'var(--gold-2)', fontWeight: 600, fontSize: 15 }}>{item.requiredPerUnit}</span> {item.unit}
                            </td>
                            <td>
                              <b style={{ fontSize: 15 }}>{item.totalRequired}</b> {item.unit}
                            </td>
                            <td>{item.currentStock} {item.unit}</td>
                            <td>
                              <strong style={{ color: item.remainingStock > 0 ? 'var(--cream)' : 'var(--red)' }}>
                                {item.remainingStock} {item.unit}
                              </strong>
                            </td>
                            <td>
                              {item.isSufficient ? (
                                <span className="tag-ok">كافٍ ✓</span>
                              ) : (
                                <span className="tag-err">
                                  عجز {item.shortage} {item.unit} ⚠
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* إجراءات الخصم والإنتاج المباشرة */}
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', background: 'var(--card-2)', padding: 16, borderRadius: 14, border: '1px solid var(--line)' }}>
                    <button
                      className="btn btn-gold"
                      disabled={!simConsumption?.isAllSufficient}
                      onClick={() => produceProductBatch(selectedProd.id, simQty)}
                    >
                      تحضير دفعة ({simQty} قطعة) وإضافتها للمخزون الجاهز
                    </button>
                    <button
                      className="btn btn-ghost"
                      disabled={!simConsumption?.isAllSufficient}
                      onClick={() => confirm(`هل تريد خصم استهلاك ${simQty} من ${selectedProd.name} من مخزون المواد الخام مباشرة؟`) && consumeIngredientsDirectly(selectedProd.id, simQty)}
                    >
                      خصم واستهلاك المكونات من المخزون فقط
                    </button>
                    {!simConsumption?.isAllSufficient && (
                      <span style={{ fontSize: 13, color: 'var(--red)' }}>
                        لا يمكن إتمام الخصم لعدم كفاية بعض المواد الخام بالمخزون.
                      </span>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* التبويب 3: دليل وصفات الأصناف */}
      {tab === 'recipes' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          {db.products.map((p) => {
            const recipe = p.recipe || []
            const maxServ = recipe.length > 0 ? getMaxServings(recipe, db.ingredients || []).maxServings : 0
            return (
              <div className="panel" key={p.id}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 14 }}>
                  <img src={p.img} alt="" style={{ width: 50, height: 50, borderRadius: 10, objectFit: 'cover' }} />
                  <div>
                    <h3 style={{ fontSize: 18 }}>{p.name}</h3>
                    <div style={{ fontSize: 13, color: 'var(--gold-2)' }}>{money(p.price)}</div>
                  </div>
                </div>

                <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
                  {recipe.length} مكونات محددة بالوصفة · يكفي لتحضير <strong style={{ color: 'var(--gold-2)' }}>{maxServ}</strong> قطعة
                </div>

                {recipe.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--muted)', padding: '10px 0' }}>لم يتم تحديد مكونات بعد.</div>
                ) : (
                  <div style={{ display: 'grid', gap: 6, marginBottom: 16 }}>
                    {recipe.map((r) => {
                      const ing = (db.ingredients || []).find((i) => i.id === r.ingredientId)
                      return (
                        <div key={r.ingredientId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '6px 10px', background: 'var(--card-2)', borderRadius: 8 }}>
                          <span>{ing?.name || 'مكون غير معروف'}</span>
                          <strong style={{ color: 'var(--gold-2)' }}>{r.amount} {ing?.unit || 'جرام'}</strong>
                        </div>
                      )
                    })}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button
                    className="btn btn-gold btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => setRecipeEditingProd(p)}
                  >
                    تعديل مقادير الوصفة
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setSelectedProdId(p.id)
                      setTab('calculator')
                    }}
                  >
                    فتح بالحاسبة
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* التبويب 4: المنتجات الجاهزة */}
      {tab === 'finished' && (
        <div className="panel tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>المنتج</th>
                <th>المخزون الجاهز (قطع)</th>
                <th>حد التنبيه</th>
                <th>الممكن تحضيره من المواد الخام</th>
                <th>تعديل سريع</th>
              </tr>
            </thead>
            <tbody>
              {db.products.map((p) => {
                const possible = p.recipe?.length ? getMaxServings(p.recipe, db.ingredients || []).maxServings : '-'
                return (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{p.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{money(p.price)}</div>
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        style={{ width: 90 }}
                        value={p.stock}
                        onChange={(e) => api.products.save({ ...p, stock: Math.max(0, Number(e.target.value)) })}
                      />
                    </td>
                    <td>{p.minStock}</td>
                    <td>
                      <span className="tag-ok">{possible} قطعة</span>
                    </td>
                    <td className="actions">
                      {[5, 10, 20].map((n) => (
                        <button
                          key={n}
                          className="btn btn-ghost btn-sm"
                          onClick={() => api.products.save({ ...p, stock: p.stock + n })}
                        >
                          +{n}
                        </button>
                      ))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* مودال تعديل مقادير الوصفة المباشر */}
      {recipeEditingProd && (
        <RecipeModal
          product={recipeEditingProd}
          onClose={() => setRecipeEditingProd(null)}
        />
      )}

      {/* مودال مادة خام جديدة / تعديل */}
      {edIng && (
        <Modal
          title={edIng.id ? `تعديل مادة خام: ${edIng.name}` : 'إضافة مادة خام جديدة إلى المخزون'}
          onClose={() => setEdIng(null)}
        >
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              api.ingredients.save(edIng)
              setEdIng(null)
            }}
          >
            <Field label="اسم المادة الخام (سكر، طحين، خميرة، حليب...)">
              <input required value={edIng.name} onChange={setIng('name')} placeholder="مثلاً: سكر أبيض ناعم" />
            </Field>
            <div className="two">
              <Field label="وحدة القياس">
                <select value={edIng.unit} onChange={setIng('unit')}>
                  <option value="جرام">جرام (g)</option>
                  <option value="مل">مل (ml)</option>
                  <option value="حبة">حبة (قطعة/بيضة)</option>
                  <option value="كجم">كيلوجرام (kg)</option>
                  <option value="لتر">لتر (L)</option>
                </select>
              </Field>
              <Field label="المخزون الابتدائي المتوفر">
                <input type="number" min="0" step="any" required value={edIng.stock} onChange={setIng('stock')} />
              </Field>
            </div>
            <div className="two">
              <Field label="حد التنبيه لانخفاض المخزون">
                <input type="number" min="0" step="any" required value={edIng.minStock} onChange={setIng('minStock')} />
              </Field>
              <Field label="التكلفة التقديرية للوحدة (ريال)">
                <input type="number" min="0" step="any" value={edIng.costPerUnit || 0} onChange={setIng('costPerUnit')} />
              </Field>
            </div>
            <div className="actions" style={{ marginTop: 12 }}>
              <button className="btn btn-gold" type="submit">حفظ المادة الخام</button>
              <button type="button" className="btn btn-ghost" onClick={() => setEdIng(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

/* ---------------- Orders ---------------- */
export function getOrderStatusWhatsAppUrl(order, targetStatus) {
  if (!order || !order.phone) return '#'
  const cleanPhone = String(order.phone).replace(/\D/g, '').replace(/^0/, '966')
  const status = targetStatus || order.status || 'قيد التحضير'
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://kifaf.vercel.app'
  const orderUrl = `${origin}/order/${order.id}`

  let statusMsg = ''
  let statusEmoji = '☕'

  switch (status) {
    case 'قيد التحضير':
      statusEmoji = '☕'
      statusMsg = 'يقوم الباريستا بتحضير وتجهيز قهوتك الآن بكل عناية وإتقان.'
      break
    case 'جاهز للاستلام':
      statusEmoji = '🎉'
      statusMsg = 'قهوتك اللذيذة جاهزة للاستلام الآن من فرع مقهى كفاف! تفضل بالزيارة.'
      break
    case 'خرج للتوصيل':
      statusEmoji = '🛵'
      statusMsg = 'طلبك في الطريق إليك الآن مع كابتن التوصيل.'
      break
    case 'مكتمل':
      statusEmoji = '✨'
      statusMsg = 'تم تسليم طلبك بنجاح، بالعافية والصحة عليك! نسعد دائماً بخدمتك.'
      break
    case 'ملغي':
      statusEmoji = '⚠️'
      statusMsg = 'تم إلغاء الطلب. نعتذر منك، ويسعدنا تواصلك معنا دائماً.'
      break
    default:
      statusEmoji = '☕'
      statusMsg = `حالة طلبك الآن: ${status}`
  }

  const lines = [
    `أهلاً بك عميلنا العزيز ${order.name || ''} في مقهى كفاف ${statusEmoji}`,
    '',
    `📌 *تحديث حالة الطلب #${order.no}*`,
    `الحالة الحالية: *${status}*`,
    statusMsg,
    '',
    order.items?.length
      ? `📋 *الأصناف:* ${order.items.map((i) => `${i.name} × ${i.qty}`).join('، ')}`
      : null,
    order.type === 'delivery' && order.address ? `📍 *العنوان:* ${order.address}` : null,
    '',
    `🔗 *رابط تتبع ومتابعة الطلب مباشرة:*`,
    orderUrl,
    '',
    'نسعد بخدمتك دائماً في مقهى كفاف ☕✨',
  ].filter(Boolean)

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`
}

function Orders() {
  const { db, setOrderStatus, notify } = useStore()
  const [f, setF] = useState('الكل')
  const list = db.orders.filter((o) => f === 'الكل' || o.status === f)

  const handleTestChime = () => {
    unlockAudio()
    playOrderChime()
    notify('🔔 تم تجربة رنين جرس الطلبات بنجاح')
  }

  return (
    <>
      <Head title="الطلبات وإدارة المطبخ">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleTestChime}
            title="تجربة صوت جرس التنبيه"
          >
            🔔 تجربة رنين الجرس
          </button>
        </div>
      </Head>
      <div className="chips">
        {['الكل', ...STATUSES].map((s) => {
          const count = s === 'الكل' ? db.orders.length : db.orders.filter((o) => o.status === s).length
          return (
            <button key={s} className={`chip ${f === s ? 'on' : ''}`} onClick={() => setF(s)}>
              {s} {count > 0 && <span className="chip-count">({count})</span>}
            </button>
          )
        })}
      </div>
      {list.length === 0 ? <div className="panel empty">لا توجد طلبات في هذه الحالة</div> : (
        <div className="panel tbl-wrap">
          <table className="orders-table">
            <thead>
              <tr>
                <th>#</th>
                <th>العميل</th>
                <th>الأصناف المطلوبة</th>
                <th>نوع الطلب</th>
                <th>الإجمالي والدفع</th>
                <th>الوقت</th>
                <th>الحالة</th>
                <th>إجراء وتحديث الحالة</th>
                <th>إشعار واتساب للعميل</th>
              </tr>
            </thead>
            <tbody>
              {list.map((o) => {
                const isNew = o.status === 'جديد'
                return (
                  <tr key={o.id} className={isNew ? 'tr-new-order' : ''}>
                    <td>
                      <b style={{ color: isNew ? 'var(--gold-2)' : 'inherit' }}>#{o.no}</b>
                      {isNew && <span className="pulse-dot" title="طلب جديد بانتظار التحضير" />}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{o.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }} dir="ltr">{o.phone}</div>
                    </td>
                    <td style={{ maxWidth: 260, fontSize: 13 }}>
                      <div style={{ fontWeight: 500 }}>
                        {o.items.map((i) => `${i.name} × ${i.qty}`).join('، ')}
                      </div>
                      {o.note && <div style={{ color: 'var(--amber)', fontSize: 12, marginTop: 3 }}>ملاحظة: {o.note}</div>}
                    </td>
                    <td>
                      <span className="order-type-tag">
                        {{ pickup: 'استلام من الفرع', dinein: `محلي${o.table ? ' (طاولة ' + o.table + ')' : ''}`, delivery: 'توصيل' }[o.type]}
                      </span>
                      {o.type === 'delivery' && (
                        <div style={{ fontSize: 12, marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {o.deliveryZone?.name && (
                            <span style={{ color: '#1f8a4c', fontWeight: 600, fontSize: 11 }}>
                              🏷️ {o.deliveryZone.name}
                            </span>
                          )}
                          {o.address && (
                            <div style={{ color: 'var(--muted)', fontSize: 11, maxWidth: 220, lineHeight: 1.3 }} title={o.address}>
                              📍 {o.address}
                            </div>
                          )}
                          <a
                            href={
                              o.mapLink ||
                              (o.deliveryLocation?.lat
                                ? `https://maps.google.com/?q=${o.deliveryLocation.lat},${o.deliveryLocation.lng}`
                                : o.address
                                ? `https://maps.google.com/?q=${encodeURIComponent(o.address)}`
                                : 'https://maps.google.com/?q=16.9555,42.5445')
                            }
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              background: '#1a73e8',
                              color: '#ffffff',
                              padding: '6px 12px',
                              borderRadius: 8,
                              fontWeight: 600,
                              fontSize: 11,
                              textDecoration: 'none',
                              marginTop: 4,
                              width: 'fit-content',
                              boxShadow: '0 2px 6px rgba(26,115,232,0.35)',
                              transition: 'all 0.15s ease',
                            }}
                            title="فتح موقع العميل مباشرة في خرائط قوقل بنقرة واحدة"
                          >
                            🗺️ فتح في Google Maps
                          </a>
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{money(o.total)}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {{ apple_pay: 'Apple Pay', card: 'بطاقة مدى/ائتمان', cash: 'عند الاستلام' }[o.paymentMethod] || 'مدفوع'}
                      </div>
                      {o.coupon && <div style={{ fontSize: 11, color: 'var(--gold-2)' }}>كوبون: {o.coupon}</div>}
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{fmt(o.createdAt)}</td>
                    <td>
                      <select
                        style={{ width: 135, padding: '6px 8px', fontSize: 12, borderRadius: 8, background: 'var(--bg-3)', color: 'var(--cream)', border: '1px solid var(--line)' }}
                        value={o.status}
                        onChange={(e) => {
                          const val = e.target.value
                          setOrderStatus(o.id, val)
                          notify(`تم تغيير حالة طلب #${o.no} إلى "${val}" ✓`)
                        }}
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        {isNew && (
                          <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                            <button
                              type="button"
                              className="btn btn-gold btn-sm quick-action-btn"
                              onClick={() => {
                                setOrderStatus(o.id, 'قيد التحضير')
                                notify(`طلب #${o.no} أصبح قيد التحضير ☕`)
                              }}
                            >
                              ☕ بدء التحضير
                            </button>
                            <a
                              className="btn btn-wa btn-sm"
                              target="_blank"
                              rel="noreferrer"
                              href={getOrderStatusWhatsAppUrl(o, 'قيد التحضير')}
                              onClick={() => setOrderStatus(o.id, 'قيد التحضير')}
                              title="بدء التحضير وإرسال إشعار فوري عبر واتساب"
                              style={{ padding: '6px 8px' }}
                            >
                              {I.wa}
                            </a>
                          </div>
                        )}
                        {o.status === 'قيد التحضير' && (
                          <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-sm quick-action-btn btn-ready"
                              onClick={() => {
                                const next = o.type === 'delivery' ? 'خرج للتوصيل' : 'جاهز للاستلام'
                                setOrderStatus(o.id, next)
                                notify(`طلب #${o.no} أصبح ${next}`)
                              }}
                            >
                              {o.type === 'delivery' ? '🛵 خرج للتوصيل' : '✓ جاهز للاستلام'}
                            </button>
                            <a
                              className="btn btn-wa btn-sm"
                              target="_blank"
                              rel="noreferrer"
                              href={getOrderStatusWhatsAppUrl(o, o.type === 'delivery' ? 'خرج للتوصيل' : 'جاهز للاستلام')}
                              onClick={() => {
                                const next = o.type === 'delivery' ? 'خرج للتوصيل' : 'جاهز للاستلام'
                                setOrderStatus(o.id, next)
                              }}
                              title={`تحديث إلى ${o.type === 'delivery' ? 'خرج للتوصيل' : 'جاهز للاستلام'} وإرسال واتساب`}
                              style={{ padding: '6px 8px' }}
                            >
                              {I.wa}
                            </a>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11, padding: '3px 8px' }}
                              onClick={() => {
                                setOrderStatus(o.id, 'جديد')
                                notify(`إعادة طلب #${o.no} إلى جديد ↩`)
                              }}
                              title="إعادة إلى جديد"
                            >
                              ↩ جديد
                            </button>
                          </div>
                        )}
                        {['جاهز للاستلام', 'خرج للتوصيل'].includes(o.status) && (
                          <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-gold btn-sm quick-action-btn"
                              onClick={() => {
                                setOrderStatus(o.id, 'مكتمل')
                                notify(`تم إكمال وتسليم طلب #${o.no} بنجاح ✓`)
                              }}
                            >
                              ✅ تسليم الطلب
                            </button>
                            <a
                              className="btn btn-wa btn-sm"
                              target="_blank"
                              rel="noreferrer"
                              href={getOrderStatusWhatsAppUrl(o, 'مكتمل')}
                              onClick={() => setOrderStatus(o.id, 'مكتمل')}
                              title="تسليم الطلب وإرسال رسالة شكر عبر واتساب"
                              style={{ padding: '6px 8px' }}
                            >
                              {I.wa}
                            </a>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11, padding: '3px 8px' }}
                              onClick={() => {
                                setOrderStatus(o.id, 'قيد التحضير')
                                notify(`إعادة طلب #${o.no} للتحضير ☕`)
                              }}
                              title="إعادة للتحضير"
                            >
                              ↩ تحضير
                            </button>
                          </div>
                        )}
                        {o.status === 'مكتمل' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 12, color: 'var(--green)', fontWeight: 600 }}>مكتمل ✓</span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11, padding: '3px 8px' }}
                              onClick={() => {
                                setOrderStatus(o.id, 'جاهز للاستلام')
                                notify(`إعادة طلب #${o.no} إلى جاهز للاستلام`)
                              }}
                              title="تعديل الحالة"
                            >
                              ↩ تراجع
                            </button>
                          </div>
                        )}
                        {o.status === 'ملغي' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 12, color: 'var(--muted)' }}>ملغي</span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11, padding: '3px 8px' }}
                              onClick={() => {
                                setOrderStatus(o.id, 'جديد')
                                notify(`إعادة تنشيط طلب #${o.no}`)
                              }}
                              title="إعادة تفعيل"
                            >
                              🔄 تنشيط
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                    <td>
                      <a
                        className="btn btn-wa btn-sm"
                        target="_blank"
                        rel="noreferrer"
                        href={getOrderStatusWhatsAppUrl(o, o.status)}
                        title={`إرسال إشعار حالة الطلب (${o.status}) للعميل عبر واتساب`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, padding: '6px 12px', fontSize: 12 }}
                      >
                        {I.wa}
                        <span>إشعار ({o.status})</span>
                      </a>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/* ---------------- Reservations ---------------- */
function Reservations() {
  const { db, api } = useStore()
  return (
    <>
      <Head title="الحجوزات" />
      {db.reservations.length === 0 ? <div className="panel empty">لا توجد حجوزات</div> : (
        <div className="panel tbl-wrap"><table>
          <thead><tr><th>الاسم</th><th>الجوال</th><th>الموعد</th><th>الأشخاص</th><th>ملاحظات</th><th>الحالة</th><th></th></tr></thead>
          <tbody>{db.reservations.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td><td>{r.phone}</td><td>{r.date} · {r.time}</td><td>{r.guests}</td>
              <td style={{ fontSize: 13 }}>{r.notes || '—'}</td>
              <td><select value={r.status} onChange={(e) => api.reservations.save({ ...r, status: e.target.value })}>{RES_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
              <td><button className="btn btn-danger btn-sm" onClick={() => api.reservations.remove(r.id)}>حذف</button></td>
            </tr>))}</tbody>
        </table></div>
      )}
    </>
  )
}

/* ---------------- Customers ---------------- */
function Customers() {
  const { db, api, notify, sendAdminNotification } = useStore()
  const [q, setQ] = useState('')
  const [resetCust, setResetCust] = useState(null)
  const [newPass, setNewPass] = useState('1234')
  const [showPass, setShowPass] = useState(false)

  // حالات مودالات إرسال الإشعارات
  const [broadcastModalOpen, setBroadcastModalOpen] = useState(false)
  const [directNotifCust, setDirectNotifCust] = useState(null)
  const [notifForm, setNotifForm] = useState({
    title: '',
    body: '',
    url: '/',
    sendWhatsApp: true,
  })

  const list = db.customers.filter((c) => c.role === 'customer' && (c.name + c.phone).includes(q))
  const spent = (cid) => db.orders.filter((o) => o.customerId === cid && o.status === 'مكتمل').reduce((s, o) => s + o.total, 0)

  const openResetModal = (c) => {
    setResetCust(c)
    // توليد رمز مؤقت فريد من 6 أرقام يصعب تخمينه
    const securePin = Math.floor(100000 + Math.random() * 900000).toString()
    setNewPass(securePin)
    setShowPass(true)
  }

  const openDirectNotifModal = (c) => {
    setDirectNotifCust(c)
    setNotifForm({
      title: `أهلاً ${c.name}، قهوتك بانتظارك في كفاف ☕`,
      body: `يسعدنا تواصلك وتقديم عروضنا الحصرية لك. تفضل بزيارتنا واستمتع بتجربتك!`,
      url: '/',
      sendWhatsApp: true,
    })
  }

  const openBroadcastModal = () => {
    setBroadcastModalOpen(true)
    setNotifForm({
      title: 'عطلة نهاية أسبوع مميزة في كفاف! ☕✨',
      body: 'استمتع اليوم بنقاط ولاء مضاعفة وعروض حصرية على مشروباتنا المختصة وحلانا الطازج.',
      url: '/',
      sendWhatsApp: false,
    })
  }

  const handleSendDirectNotif = async (e) => {
    e.preventDefault()
    if (!directNotifCust) return
    if (!notifForm.title.trim() || !notifForm.body.trim()) {
      alert('يرجى كتابة عنوان الإشعار ونصه')
      return
    }

    await sendAdminNotification({
      targetType: 'customer',
      customerId: directNotifCust.id,
      customerPhone: directNotifCust.phone,
      customerName: directNotifCust.name,
      title: notifForm.title.trim(),
      body: notifForm.body.trim(),
      url: notifForm.url || '/',
      sendWhatsApp: notifForm.sendWhatsApp,
    })

    setDirectNotifCust(null)
  }

  const handleSendBroadcast = async (e) => {
    e.preventDefault()
    if (!notifForm.title.trim() || !notifForm.body.trim()) {
      alert('يرجى كتابة عنوان الإشعار ونصه')
      return
    }

    await sendAdminNotification({
      targetType: 'all',
      title: notifForm.title.trim(),
      body: notifForm.body.trim(),
      url: notifForm.url || '/',
    })

    setBroadcastModalOpen(false)
  }

  const handleSavePassword = (sendWa = false) => {
    if (!resetCust) return
    const p = String(newPass || '').trim()
    if (!p || p.length < 4) {
      alert('كلمة المرور المؤقتة يجب ألا تقل عن 4 خانات')
      return
    }
    // يتم حفظ كلمة المرور مع وسم needsPasswordChange ليجبر العميل على تغييرها فور الدخول
    api.customers.save({ ...resetCust, pass: p, needsPasswordChange: true })
    notify(`تم إنشاء كلمة المرور المؤقتة للعميل (${resetCust.name}) بنجاح ✓`)

    if (sendWa) {
      const cleanPhone = resetCust.phone.replace(/^0/, '966')
      const origin = window.location.origin
      const msg = [
        `أهلاً بك عميلنا العزيز ${resetCust.name} في مقهى كفاف ☕`,
        'تم إنشاء كلمة مرور مؤقتة لحسابك لمساعدتك في تسجيل الدخول.',
        '',
        `📱 رقم الجوال: ${resetCust.phone}`,
        `🔑 كلمة المرور المؤقتة: ${p}`,
        '',
        '🔒 لحماية خصوصيتك التامة، سيطلب منك النظام فور تسجيل الدخول تعيين كلمة مرور جديدة وسرية خاصة بك لن تظهر لأحد.',
        '',
        `رابط الدخول السريع: ${origin}/account`,
      ].join('\n')
      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank')
    }

    setResetCust(null)
  }

  return (
    <>
      <Head title="إدارة العملاء والإشعارات">
        <button
          type="button"
          className="btn btn-gold"
          onClick={openBroadcastModal}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}
        >
          📢 إرسال إشعار عام للكل (Broadcast)
        </button>
        <input style={{ width: 220 }} placeholder="بحث بالاسم أو الجوال" value={q} onChange={(e) => setQ(e.target.value)} />
      </Head>
      <div className="panel tbl-wrap">
        <table>
          <thead>
            <tr>
              <th>الاسم</th>
              <th>الجوال</th>
              <th>الطلبات</th>
              <th>الإنفاق</th>
              <th>النقاط</th>
              <th>أمان الحساب والخصوصية</th>
              <th>إجراءات الحساب والإشعارات</th>
              <th>تعديل النقاط / حذف</th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.name}</strong></td>
                <td><span dir="ltr">{c.phone}</span></td>
                <td>{db.orders.filter((o) => o.customerId === c.id).length}</td>
                <td>{money(spent(c.id))}</td>
                <td><b style={{ color: 'var(--gold-2)' }}>{c.points}</b></td>
                <td>
                  {c.needsPasswordChange ? (
                    <span style={{ fontSize: 12, padding: '4px 9px', borderRadius: 6, background: 'rgba(230, 126, 34, 0.15)', color: '#e67e22', display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
                      <span>⏳</span>
                      <span>مؤقتة (بانتظار التعيين)</span>
                    </span>
                  ) : (
                    <span style={{ fontSize: 12, padding: '4px 9px', borderRadius: 6, background: 'rgba(46, 204, 113, 0.12)', color: '#2ecc71', display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
                      <span>🔒</span>
                      <span>مشفرة وخاصة بالعميل</span>
                    </span>
                  )}
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ color: '#2ecc71', borderColor: 'rgba(46, 204, 113, 0.4)', gap: 4 }}
                      onClick={() => openDirectNotifModal(c)}
                      title="إرسال إشعار خاص ومباشر لهذا العميل"
                    >
                      🔔 إشعار خاص
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ color: 'var(--gold-2)', borderColor: 'var(--gold-2)', gap: 4 }}
                      onClick={() => openResetModal(c)}
                      title="إنشاء كلمة مرور مؤقتة لمساعدة العميل في تسجيل الدخول"
                    >
                      🔑 إنشاء كلمة مؤقتة
                    </button>
                    <a
                      className="btn btn-wa btn-sm"
                      target="_blank"
                      rel="noreferrer"
                      href={`https://wa.me/${c.phone.replace(/^0/, '966')}`}
                      title="مراسلة العميل عبر واتساب"
                    >
                      {I.wa}
                    </a>
                  </div>
                </td>
                <td className="actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => api.customers.save({ ...c, points: c.points + 50 })}>+50</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => api.customers.save({ ...c, points: Math.max(0, c.points - 50) })}>−50</button>
                  <button className="btn btn-danger btn-sm" onClick={() => confirm('حذف العميل نهائياً؟') && api.customers.remove(c.id)}>حذف</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <div className="empty">لا يوجد عملاء</div>}
      </div>

      {/* مودال إرسال إشعار خاص لعميل محدد */}
      {directNotifCust && (
        <Modal title={`إرسال إشعار خاص للعميل: ${directNotifCust.name}`} onClose={() => setDirectNotifCust(null)}>
          <form className="form" onSubmit={handleSendDirectNotif}>
            <div style={{ background: 'var(--bg-2)', padding: 12, borderRadius: 12, border: '1px solid var(--line)', marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                <span>العميل: <strong>{directNotifCust.name}</strong></span>
                <span dir="ltr" style={{ fontWeight: 600 }}>{directNotifCust.phone}</span>
                <span style={{ color: 'var(--gold-2)', fontWeight: 700 }}>{directNotifCust.points} نقطة</span>
              </div>
            </div>

            <Field label="عنوان الإشعار">
              <input
                type="text"
                required
                placeholder="مثال: قهوتك المفضلة بانتظارك ☕"
                value={notifForm.title}
                onChange={(e) => setNotifForm({ ...notifForm, title: e.target.value })}
                autoFocus
              />
            </Field>

            <Field label="نص الإشعار">
              <textarea
                rows="3"
                required
                placeholder="اكتب رسالتك الخاصة للعميل هنا..."
                value={notifForm.body}
                onChange={(e) => setNotifForm({ ...notifForm, body: e.target.value })}
              />
            </Field>

            <Field label="رابط التوجيه عند النقر (اختياري)">
              <input
                type="text"
                placeholder="مثال: / أو /account"
                value={notifForm.url}
                onChange={(e) => setNotifForm({ ...notifForm, url: e.target.value })}
              />
            </Field>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0 14px', cursor: 'pointer', fontSize: 13, color: 'var(--cream)' }}>
              <input
                type="checkbox"
                checked={notifForm.sendWhatsApp}
                onChange={(e) => setNotifForm({ ...notifForm, sendWhatsApp: e.target.checked })}
              />
              <span>💬 إرسال نسخة عبر محادثة واتساب فوراً للعميل</span>
            </label>

            <div className="actions" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setDirectNotifCust(null)}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-gold" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>🔔</span>
                <span>إرسال الإشعار الخاص للعميل</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* مودال إرسال إشعار عام للكل (Broadcast) */}
      {broadcastModalOpen && (
        <Modal title="إرسال إشعار عام لجميع العملاء 📢" onClose={() => setBroadcastModalOpen(false)}>
          <form className="form" onSubmit={handleSendBroadcast}>
            <div style={{ background: 'rgba(214,167,106,0.1)', padding: 12, borderRadius: 12, border: '1px solid var(--gold-line)', marginBottom: 12, fontSize: 13, color: 'var(--cream)', lineHeight: 1.5 }}>
              📢 <strong>إشعار عام (Broadcast):</strong> سيصل هذا الإشعار لجميع المشتركين عبر متصفحاتهم وسيظهر في شاشاتهم وصندوق رسائل حساباتهم.
            </div>

            <Field label="عنوان الإشعار العام">
              <input
                type="text"
                required
                placeholder="مثال: عطلة نهاية أسبوع مميزة في كفاف! ✨"
                value={notifForm.title}
                onChange={(e) => setNotifForm({ ...notifForm, title: e.target.value })}
                autoFocus
              />
            </Field>

            <Field label="نص الإشعار العام">
              <textarea
                rows="3"
                required
                placeholder="اكتب الإعلان أو العرض العام الموجه للجميع..."
                value={notifForm.body}
                onChange={(e) => setNotifForm({ ...notifForm, body: e.target.value })}
              />
            </Field>

            <Field label="رابط التوجيه عند النقر (اختياري)">
              <input
                type="text"
                placeholder="مثال: / أو /account"
                value={notifForm.url}
                onChange={(e) => setNotifForm({ ...notifForm, url: e.target.value })}
              />
            </Field>

            <div className="actions" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setBroadcastModalOpen(false)}>
                إلغاء
              </button>
              <button type="submit" className="btn btn-gold" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>🚀</span>
                <span>إرسال الإشعار للجميع الآن</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {resetCust && (
        <Modal title={`إنشاء كلمة مرور مؤقتة للعميل: ${resetCust.name}`} onClose={() => setResetCust(null)}>
          <div className="form">
            <div style={{ background: 'var(--bg-2)', padding: 14, borderRadius: 12, border: '1px solid var(--line)', marginBottom: 12 }}>
              <div style={{ marginBottom: 6 }}><strong>العميل:</strong> {resetCust.name}</div>
              <div style={{ marginBottom: 6 }}><strong>رقم الجوال:</strong> <span dir="ltr">{resetCust.phone}</span></div>
              <div style={{ fontSize: 13, color: '#2ecc71', display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, fontWeight: 600 }}>
                <span>🔒</span>
                <span>كلمة المرور الحالية: سرية ومشفرة للعميل ولا يمكن لأحد الاطلاع عليها</span>
              </div>
            </div>

            <div style={{ background: 'rgba(214, 167, 106, 0.1)', border: '1px dashed var(--gold-2)', padding: '10px 14px', borderRadius: 10, fontSize: 12.5, lineHeight: 1.6, color: 'var(--cream)', marginBottom: 12 }}>
              🔑 <strong>حماية خصوصية العميل:</strong> كمدير للنظام يمكنك فقط إنشاء كلمة مرور مؤقتة لمساعدة العميل على تسجيل الدخول. بمجرد دخوله، سيُطلب منه تعيين كلمة مرور جديدة وسرية خاصة به ولن تظهر هنا أبداً.
            </div>

            <Field label="كلمة المرور المؤقتة للعميل">
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type={showPass ? 'text' : 'password'}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder="أدخل كلمة المرور المؤقتة"
                  autoFocus
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowPass(!showPass)}
                  style={{ whiteSpace: 'nowrap' }}
                >
                  {showPass ? 'إخفاء' : 'إظهار'}
                </button>
              </div>
            </Field>

            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setNewPass(Math.floor(100000 + Math.random() * 900000).toString())}
              >
                🎲 كود عشوائي آمن (6 أرقام)
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setNewPass('1234')}
              >
                ⚡ تعيين: 1234
              </button>
            </div>

            <div className="actions" style={{ marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-gold"
                onClick={() => handleSavePassword(false)}
                style={{ flex: 1, justifyContent: 'center' }}
              >
                💾 حفظ كلمة المرور المؤقتة
              </button>
              <button
                type="button"
                className="btn btn-wa"
                onClick={() => handleSavePassword(true)}
                style={{ flex: 1, justifyContent: 'center', background: '#25D366', color: '#fff' }}
              >
                💬 حفظ وإرسال للعميل عبر واتساب
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

/* ---------------- Coupons ---------------- */
function Coupons() {
  const { db, api } = useStore()
  const [ed, setEd] = useState(null)
  const blank = { code: '', type: 'percent', value: 10, minOrder: 0, active: true, uses: 0 }
  return (
    <>
      <Head title="الكوبونات"><button className="btn btn-gold btn-sm" onClick={() => setEd(blank)}>+ كوبون جديد</button></Head>
      <div className="panel tbl-wrap"><table>
        <thead><tr><th>الكود</th><th>الخصم</th><th>حد أدنى</th><th>الاستخدام</th><th>فعّال</th><th></th></tr></thead>
        <tbody>{db.coupons.map((c) => (
          <tr key={c.id}>
            <td><b style={{ letterSpacing: 1 }}>{c.code}</b></td>
            <td>{c.type === 'percent' ? `${c.value}%` : money(c.value)}</td>
            <td>{money(c.minOrder)}</td><td>{c.uses}</td>
            <td><Switch on={c.active} onChange={(v) => api.coupons.save({ ...c, active: v })} /></td>
            <td className="actions"><button className="btn btn-ghost btn-sm" onClick={() => setEd(c)}>تعديل</button>
              <button className="btn btn-danger btn-sm" onClick={() => api.coupons.remove(c.id)}>حذف</button></td>
          </tr>))}</tbody>
      </table></div>
      {ed && (
        <Modal title={ed.id ? 'تعديل كوبون' : 'كوبون جديد'} onClose={() => setEd(null)}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); api.coupons.save({ ...ed, code: ed.code.toUpperCase() }); setEd(null) }}>
            <Field label="الكود"><input required value={ed.code} onChange={(e) => setEd({ ...ed, code: e.target.value })} /></Field>
            <div className="two">
              <Field label="النوع"><select value={ed.type} onChange={(e) => setEd({ ...ed, type: e.target.value })}><option value="percent">نسبة %</option><option value="fixed">مبلغ ثابت</option></select></Field>
              <Field label="القيمة"><input type="number" min="0" required value={ed.value} onChange={(e) => setEd({ ...ed, value: Number(e.target.value) })} /></Field>
            </div>
            <Field label="الحد الأدنى للطلب"><input type="number" min="0" value={ed.minOrder} onChange={(e) => setEd({ ...ed, minOrder: Number(e.target.value) })} /></Field>
            <div className="actions"><button className="btn btn-gold" type="submit">حفظ</button><button type="button" className="btn btn-ghost" onClick={() => setEd(null)}>إلغاء</button></div>
          </form>
        </Modal>
      )}
    </>
  )
}

/* ---------------- Offers ---------------- */
function Offers() {
  const { db, api } = useStore()
  const [ed, setEd] = useState(null)
  const blank = { title: '', desc: '', badge: 'عرض', active: true }
  const set = (k) => (e) => setEd({ ...ed, [k]: e.target.value })
  return (
    <>
      <Head title="العروض"><button className="btn btn-gold btn-sm" onClick={() => setEd(blank)}>+ عرض جديد</button></Head>
      <div className="offers">{db.offers.map((o) => (
        <div className="offer" key={o.id} style={{ opacity: o.active ? 1 : 0.5 }}>
          <span className="b">{o.badge}</span>
          <h3>{o.title}</h3><p>{o.desc}</p>
          <div className="actions" style={{ marginTop: 16, position: 'relative', zIndex: 1 }}>
            <Switch on={o.active} onChange={(v) => api.offers.save({ ...o, active: v })} />
            <button className="btn btn-ghost btn-sm" onClick={() => setEd(o)}>تعديل</button>
            <button className="btn btn-danger btn-sm" onClick={() => api.offers.remove(o.id)}>حذف</button>
          </div>
        </div>))}</div>
      {ed && (
        <Modal title={ed.id ? 'تعديل عرض' : 'عرض جديد'} onClose={() => setEd(null)}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); api.offers.save(ed); setEd(null) }}>
            <Field label="العنوان"><input required value={ed.title} onChange={set('title')} /></Field>
            <Field label="الوصف"><textarea rows="2" value={ed.desc} onChange={set('desc')} /></Field>
            <Field label="الشارة"><input value={ed.badge} onChange={set('badge')} /></Field>
            <div className="actions"><button className="btn btn-gold" type="submit">حفظ</button><button type="button" className="btn btn-ghost" onClick={() => setEd(null)}>إلغاء</button></div>
          </form>
        </Modal>
      )}
    </>
  )
}

/* ---------------- Settings ---------------- */
function Settings() {
  const { db, saveSettings, resetAll, notify } = useStore()
  const [s, setS] = useState(db.settings)
  const set = (k, num) => (e) => setS({ ...s, [k]: num ? Number(e.target.value) : e.target.value })
  return (
    <>
      <Head title="الإعدادات" />
      <form className="panel form" style={{ maxWidth: 640 }} onSubmit={(e) => { e.preventDefault(); saveSettings(s); notify('تم حفظ الإعدادات') }}>
        <div className="two">
          <Field label="اسم المقهى"><input value={s.name} onChange={set('name')} /></Field>
          <Field label="رقم واتساب (بصيغة دولية بدون +)"><input value={s.whatsapp} onChange={set('whatsapp')} dir="ltr" /></Field>
        </div>
        <Field label="العنوان"><input value={s.address} onChange={set('address')} /></Field>
        <Field label="ساعات العمل"><input value={s.hours} onChange={set('hours')} /></Field>
        <h3 style={{ marginTop: 8 }}>نظام الولاء</h3>
        <div className="two">
          <Field label="نقاط لكل ريال"><input type="number" min="0" step="0.1" value={s.pointsPerRiyal} onChange={set('pointsPerRiyal', true)} /></Field>
          <Field label="نقاط الاستبدال"><input type="number" min="1" value={s.redeemPoints} onChange={set('redeemPoints', true)} /></Field>
        </div>
        <Field label="قيمة الخصم عند الاستبدال بالريال السعودي"><input type="number" min="1" value={s.redeemValue} onChange={set('redeemValue', true)} /></Field>
        <div className="actions"><button className="btn btn-gold" type="submit">حفظ</button>
          <button type="button" className="btn btn-danger" onClick={() => confirm('سيتم مسح كل البيانات وإعادة البيانات التجريبية. متأكد؟') && resetAll()}>إعادة ضبط البيانات</button></div>
      </form>
    </>
  )
}

function DeliveryZonesManager() {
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
  useEffect(() => {
    if (settings && (settings.branchCoords?.lat != null || settings.defaultDeliveryFee != null)) {
      setLocalSettings({
        defaultDeliveryFee: settings.defaultDeliveryFee ?? 10,
        allowOutsideDelivery: settings.allowOutsideDelivery ?? false,
        outsideDeliveryFee: settings.outsideDeliveryFee ?? 25,
        branchLat: settings.branchCoords?.lat ?? DEFAULT_BRANCH_COORDS.lat,
        branchLng: settings.branchCoords?.lng ?? DEFAULT_BRANCH_COORDS.lng,
        branchName: settings.branchCoords?.name ?? DEFAULT_BRANCH_COORDS.name,
      })
    }
  }, [
    settings.branchCoords?.lat,
    settings.branchCoords?.lng,
    settings.branchCoords?.name,
    settings.defaultDeliveryFee,
    settings.allowOutsideDelivery,
    settings.outsideDeliveryFee,
  ])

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
    notify(`تم تثبيت موقع الفرع بنجاح ☕📍 (${newCoords.lat}, ${newCoords.lng})`)
  }

  const handleParseMapLinkOrCoords = (str) => {
    if (!str || !str.trim()) return
    const trimmed = str.trim()
    const match = trimmed.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/) || trimmed.match(/[@\?&]q?=?(-?\d+\.\d+),(-?\d+\.\d+)/)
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
      <Head title="خريطة ونطاقات التوصيل 🗺️" />

      <div className="panel" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>خريطة رسم النطاقات والتسعير الجغرافي</h3>
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '4px 0 0' }}>
              انقر على زر «✏️ رسم نطاق توصيل جديد» ثم انقر على الخريطة لتحديد زوايا المربع أو المضلع لتحديد سعره للعملاء.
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

      <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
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
          <h3 style={{ marginBottom: 12 }}>سياسة التسعير العامة ⚙️</h3>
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
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--gold-2)' }}>☕ تحديد ونقل موقع الفرع:</span>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={handleDetectBranchGPS}
                >
                  📍 جلب موقعي الحالي كفرع (GPS)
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
              <p style={{ margin: 0, fontSize: 11, color: 'var(--muted)' }}>
                💡 يمكنك أيضاً النقر على زر «☕ تحديد مكان الفرع على الخريطة» بالأعلى أو سحب علامة الكوب ☕ لنقله في ثانية واحدة!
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

const NAV = [
  ['', 'لوحة المعلومات', I.chart],
  ['products', 'المنتجات والمنيو', I.bean],
  ['inventory', 'المخزون والمكونات', I.box],
  ['orders', 'الطلبات', I.list],
  ['delivery-zones', 'نطاقات وخريطة التوصيل', <span key="map-icon" style={{ fontSize: 16 }}>🗺️</span>],
  ['reservations', 'الحجوزات', I.cal],
  ['customers', 'العملاء', I.users],
  ['coupons', 'الكوبونات', I.tag],
  ['offers', 'العروض', I.gift],
  ['settings', 'الإعدادات', I.gear],
]

const HamburgerIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="3" y1="6" x2="21" y2="6" />
    <line x1="3" y1="12" x2="21" y2="12" />
    <line x1="3" y1="18" x2="21" y2="18" />
  </svg>
)

export default function Admin() {
  const { isAdmin, logout, toast, db, setOrderStatus, notify } = useStore()
  const navigate = useNavigate()
  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem('kifaf.admin_sound') !== 'false')
  const [newOrderAlert, setNewOrderAlert] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const prevOrderIdsRef = useRef(new Set(db.orders.map((o) => o.id)))
  const isInitialMount = useRef(true)

  if (!isAdmin) return <Navigate to="/account" replace />
  const newOrders = db.orders.filter((o) => o.status === 'جديد').length

  const toggleSound = (enabled) => {
    setSoundEnabled(enabled)
    localStorage.setItem('kifaf.admin_sound', String(enabled))
    if (enabled) {
      unlockAudio()
      playOrderChime()
      notify('🔊 تم تفعيل جرس تنبيه الطلبات الجديدة')
    } else {
      notify('🔇 تم كتم صوت التنبيه')
    }
  }

  const handleTestSound = () => {
    unlockAudio()
    playOrderChime()
    notify('🔔 صوت جرس التنبيه (يعمل بنجاح!)')
  }

  // الكشف عن وصول طلب جديد فورياً وتشغيل الجرس التنبيهي للكاشير والباريستا
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false
      prevOrderIdsRef.current = new Set(db.orders.map((o) => o.id))
      return
    }

    const currentIds = new Set(db.orders.map((o) => o.id))
    const incoming = db.orders.filter((o) => !prevOrderIdsRef.current.has(o.id) && o.status === 'جديد')

    if (incoming.length > 0) {
      const latest = incoming[0]
      setNewOrderAlert(latest)
      if (soundEnabled) {
        unlockAudio()
        playOrderChime()
      }
      notify(`🔔 طلب جديد وصل: #${latest.no} (${latest.name})`)
    }

    prevOrderIdsRef.current = currentIds
  }, [db.orders, soundEnabled, notify])

  return (
    <div className="admin admin-body">
      {/* خلفية معتمة تظهر عند فتح القائمة بالآيباد والجوال */}
      {menuOpen && <div className="admin-drawer-overlay" onClick={() => setMenuOpen(false)} />}

      <aside className={`side ${menuOpen ? 'open' : ''}`}>
        <div className="side-drawer-header">
          <Logo />
          <button
            type="button"
            className="side-close-btn"
            onClick={() => setMenuOpen(false)}
            aria-label="إغلاق القائمة"
            title="إغلاق القائمة"
          >
            ✕
          </button>
        </div>

        {/* أداة التحكم بتنبيهات وجرس الطلبات للكاشير والباريستا */}
        <div className="admin-sound-widget">
          <div className="admin-sound-widget-row">
            <span className="sound-label">جرس التنبيه</span>
            <button
              type="button"
              className={`sound-switch-btn ${soundEnabled ? 'on' : 'off'}`}
              onClick={() => toggleSound(!soundEnabled)}
              title={soundEnabled ? 'كتم الصوت' : 'تشغيل الصوت'}
            >
              {soundEnabled ? '🔊 مفعّل' : '🔇 مكتوم'}
            </button>
          </div>
          <button
            type="button"
            className="sound-test-link"
            onClick={handleTestSound}
          >
            🔔 تجربة رنين الجرس
          </button>
        </div>

        {NAV.map(([to, t, ic]) => (
          <NavLink
            key={to}
            to={`/admin/${to}`}
            end={to === ''}
            className={({ isActive }) => (isActive ? 'active' : '')}
            onClick={() => setMenuOpen(false)}
          >
            {ic}{t}{to === 'orders' && newOrders > 0 && <span className="pill s-جديد" style={{ marginRight: 'auto' }}>{newOrders}</span>}
          </NavLink>
        ))}
        <div className="sep" />
        <Link to="/" onClick={() => setMenuOpen(false)}>{I.home}الموقع</Link>
        <a href="#" onClick={(e) => { e.preventDefault(); setMenuOpen(false); logout() }}>{I.out}تسجيل الخروج</a>
      </aside>

      <div className="amain">
        {/* شريط رأس متجاوب للآيباد والجوال مع زر الخطوط الثلاثة لفتح القائمة وتوفير مساحة العمل */}
        <div className="admin-tablet-bar">
          <button
            type="button"
            className="admin-hamburger-btn"
            onClick={() => setMenuOpen(true)}
            aria-label="فتح القائمة الجانبية"
            title="القائمة"
          >
            <HamburgerIcon />
            {newOrders > 0 && <span className="admin-menu-badge">{newOrders}</span>}
          </button>

          <div className="admin-tablet-brand">
            <strong>لوحة التحكم</strong>
            <span className="admin-badge-kifaf">كفاف</span>
          </div>

          <div className="admin-tablet-actions">
            <button
              type="button"
              className={`sound-switch-btn ${soundEnabled ? 'on' : 'off'}`}
              onClick={() => toggleSound(!soundEnabled)}
              title={soundEnabled ? 'كتم الصوت' : 'تشغيل الصوت'}
              style={{ fontSize: 12, padding: '5px 10px' }}
            >
              {soundEnabled ? '🔊' : '🔇'}
            </button>
          </div>
        </div>
        {/* بنر إشعار فوري عند وصول طلب جديد */}
        {newOrderAlert && (
          <div className="admin-new-order-banner" role="alert">
            <div className="banner-bell">🔔</div>
            <div className="banner-content">
              <div className="banner-title">
                <strong>وصل طلب جديد الآن للكاشير والباريستا!</strong>
                <span className="banner-order-no">#{newOrderAlert.no}</span>
                <span className="banner-order-type">
                  {{ pickup: 'استلام', dinein: 'محلي', delivery: 'توصيل' }[newOrderAlert.type]}
                </span>
              </div>
              <div className="banner-details">
                <span>العميل: <b>{newOrderAlert.name}</b></span>
                <span>•</span>
                <span>المبلغ: <b style={{ color: 'var(--gold-2)' }}>{money(newOrderAlert.total)}</b></span>
                <span>•</span>
                <span className="banner-items-list">
                  {newOrderAlert.items.map((i) => `${i.name} × ${i.qty}`).join('، ')}
                </span>
                {newOrderAlert.type === 'delivery' && (newOrderAlert.mapLink || newOrderAlert.deliveryLocation) && (
                  <a
                    href={newOrderAlert.mapLink || `https://maps.google.com/?q=${newOrderAlert.deliveryLocation.lat},${newOrderAlert.deliveryLocation.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      background: '#1a73e8',
                      color: '#ffffff',
                      padding: '3px 8px',
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 600,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      marginRight: 6,
                    }}
                    title="فتح موقع العميل مباشرة في خرائط قوقل"
                  >
                    🗺️ موقع التوصيل في Google Maps
                  </a>
                )}
              </div>
            </div>
            <div className="banner-actions">
              <button
                type="button"
                className="btn btn-gold btn-sm"
                onClick={() => {
                  setOrderStatus(newOrderAlert.id, 'قيد التحضير')
                  notify(`تم بدء تحضير طلب #${newOrderAlert.no} ☕`)
                  setNewOrderAlert(null)
                }}
              >
                ☕ بدء التحضير فوراً
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setNewOrderAlert(null)
                  navigate('/admin/orders')
                }}
              >
                عرض كل الطلبات
              </button>
              <button
                type="button"
                className="banner-close-btn"
                onClick={() => setNewOrderAlert(null)}
                title="إغلاق التنبيه"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="products" element={<Products />} />
          <Route path="inventory" element={<Inventory />} />
          <Route path="orders" element={<Orders />} />
          <Route path="delivery-zones" element={<DeliveryZonesManager />} />
          <Route path="reservations" element={<Reservations />} />
          <Route path="customers" element={<Customers />} />
          <Route path="coupons" element={<Coupons />} />
          <Route path="offers" element={<Offers />} />
          <Route path="settings" element={<Settings />} />
        </Routes>
      </div>
      {toast && <div className="toast" key={toast.id}>{toast.msg}</div>}
    </div>
  )
}
