import { useState } from 'react'
import { useStore, money } from '../store.jsx'
import { getMaxServings } from '../utils/inventory.js'
import { UNITS, ingredientUnitCost, roundQty } from '../utils/costing.js'
import { formatAmount } from '../utils/pricing.js'
import { ResponsiveTable } from '../components/ResponsiveTable.jsx'
import { Modal, Field, Head } from './AdminShared.jsx'
import { RecipeModal } from './Products.jsx'
import { Preparations } from './Preparations.jsx'
import { CostBreakdown } from './CostBreakdown.jsx'

export function Inventory() {
  const { db, api } = useStore()
  const [tab, setTab] = useState('ingredients') // 'ingredients' | 'preparations' | 'recipes' | 'finished'
  const [edIng, setEdIng] = useState(null)
  const [pkgCount, setPkgCount] = useState('')
  const [recipeEditingProd, setRecipeEditingProd] = useState(null)

  const ingredients = db.ingredients || []
  const preparations = db.preparations || []
  const nonRecipeProducts = (db.products || []).filter((p) => !(p.recipe && p.recipe.length > 0))

  const blankIng = {
    name: '',
    unit: 'جرام',
    packagePrice: '',
    packageSize: '',
    stock: '',
    minStock: '',
    costPerUnit: 0,
  }

  const openNewIng = () => {
    setPkgCount('')
    setEdIng(blankIng)
  }

  const openEditIng = (ing) => {
    const size = Number(ing.packageSize) || 0
    setPkgCount(size > 0 ? roundQty((Number(ing.stock) || 0) / size) : '')
    setEdIng({
      ...ing,
      packagePrice: ing.packagePrice ? Number(ing.packagePrice) : '',
      packageSize: size || '',
    })
  }

  const setIng = (k) => (e) => {
    const val =
      e.target.type === 'number'
        ? (e.target.value === '' ? '' : Number(e.target.value))
        : e.target.value
    setEdIng((prev) => {
      const next = { ...prev, [k]: val }
      next.costPerUnit = ingredientUnitCost(next)
      return next
    })
  }

  const handlePkgCountChange = (countVal) => {
    if (countVal === '') {
      setPkgCount('')
      setEdIng((prev) => ({ ...prev, stock: prev.id ? prev.stock : '' }))
      return
    }
    const c = Math.max(0, Number(countVal) || 0)
    setPkgCount(c)
    setEdIng((prev) => {
      const size = Number(prev?.packageSize) || 0
      if (size <= 0) return prev
      return { ...prev, stock: roundQty(c * size) }
    })
  }

  const handlePkgSizeChange = (sizeVal) => {
    if (sizeVal === '') {
      setEdIng((prev) => {
        const next = { ...prev, packageSize: '' }
        next.costPerUnit = ingredientUnitCost(next)
        return next
      })
      return
    }
    const size = Math.max(0, Number(sizeVal) || 0)
    setEdIng((prev) => {
      const next = { ...prev, packageSize: size }
      if (!prev.id && size > 0 && pkgCount !== '') {
        next.stock = roundQty(Number(pkgCount) * size)
      }
      next.costPerUnit = ingredientUnitCost(next)
      return next
    })
  }

  const modalUnitCost = edIng ? ingredientUnitCost(edIng) : 0

  return (
    <>
      <Head title="إدارة المخزون والتكاليف">
        {tab === 'ingredients' && (
          <button className="btn btn-gold btn-sm" onClick={openNewIng}>+ مادة خام جديدة</button>
        )}
      </Head>

      {/* شريط التبويبات الفرعية */}
      <div className="sub-tabs">
        {[
          ['ingredients', 'المواد الخام'],
          ['preparations', 'نصف مصنّعة'],
          ['recipes', 'الوصفات والتكاليف'],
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
          <ResponsiveTable>
            <thead>
              <tr>
                <th>المادة الخام</th>
                <th>العبوة والتكلفة</th>
                <th>المخزون الحالي</th>
                <th>حد التنبيه</th>
                <th>الحالة</th>
                <th>تعديل سريع</th>
                <th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {ingredients.map((ing) => {
                const stock = Number(ing.stock) || 0
                const min = Number(ing.minStock) || 0
                const pkgPrice = Number(ing.packagePrice) || 0
                const pkgSize = Number(ing.packageSize) || 0
                const unitCost = ingredientUnitCost(ing)
                const isOut = stock <= 0
                const isLow = stock <= min
                const equivPacks = pkgSize > 0 ? roundQty(stock / pkgSize) : null

                return (
                  <tr key={ing.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{ing.name}</div>
                      <span className="pill s-جاهز" style={{ marginTop: 4 }}>{ing.unit}</span>
                    </td>
                    <td>
                      {pkgSize > 0 ? (
                        <div style={{ fontSize: 13 }}>
                          <div>{formatAmount(pkgPrice)} ريال / {pkgSize} {ing.unit}</div>
                          <div style={{ color: 'var(--gold-2)', fontSize: 12 }}>
                            {unitCost.toFixed(4).replace(/\.?0+$/, '') || '0'} ريال/{ing.unit}
                          </div>
                        </div>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {unitCost > 0 ? `${unitCost.toFixed(4).replace(/\.?0+$/, '')} ريال/${ing.unit}` : 'بدون تسعير عبوة'}
                        </span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          style={{ width: 96 }}
                          value={ing.stock}
                          onChange={(e) => api.ingredients.save({ ...ing, stock: Math.max(0, Number(e.target.value)) })}
                        />
                        <span style={{ fontSize: 13, color: 'var(--muted)' }}>{ing.unit}</span>
                      </div>
                      {equivPacks !== null && (
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>
                          ≈ {equivPacks} عبوة
                        </div>
                      )}
                    </td>
                    <td>{ing.minStock} {ing.unit}</td>
                    <td>
                      {isOut ? (
                        <span className="tag-err">نفد المخزون</span>
                      ) : isLow ? (
                        <span className="tag-warn">مخزون منخفض</span>
                      ) : (
                        <span className="tag-ok">متوفر</span>
                      )}
                    </td>
                    <td>
                      <div className="quick-qty-btns">
                        {pkgSize > 0 && (
                          <>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, pkgSize)}>+1 عبوة</button>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, pkgSize * 2)}>+2 عبوة</button>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, -pkgSize)}>−1 عبوة</button>
                          </>
                        )}
                        {ing.unit === 'حبة' ? (
                          <>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, 6)}>+6</button>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, -1)}>−1</button>
                          </>
                        ) : ing.unit === 'كجم' || ing.unit === 'لتر' ? (
                          <>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, 1)}>+1</button>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, -0.5)}>−0.5</button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, 500)}>+500</button>
                            <button onClick={() => api.ingredients.adjustStock(ing.id, -100)}>−100</button>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => openEditIng(ing)}>تعديل</button>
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
          </ResponsiveTable>
        </div>
      )}

      {/* التبويب 2: المواد نصف المصنّعة */}
      {tab === 'preparations' && <Preparations />}

      {/* التبويب 3: دليل الوصفات والتكاليف */}
      {tab === 'recipes' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 20 }}>
          {db.products.map((p) => {
            const recipe = p.recipe || []
            const maxServ = recipe.length > 0 ? getMaxServings(recipe, ingredients, preparations).maxServings : null
            return (
              <div className="panel" key={p.id}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
                  <img src={p.img} alt="" style={{ width: 50, height: 50, borderRadius: 10, objectFit: 'cover' }} />
                  <div style={{ flex: 1 }}>
                    <h3 style={{ fontSize: 18 }}>{p.name}</h3>
                    <div style={{ fontSize: 13, color: 'var(--gold-2)' }}>سعر البيع: {money(p.price)}</div>
                  </div>
                  {maxServ !== null && (
                    <span className={maxServ > 0 ? 'tag-ok' : 'tag-err'}>
                      يكفي لـ {maxServ} قطعة
                    </span>
                  )}
                </div>

                {recipe.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--muted)', padding: '10px 0' }}>
                    منتج بدون وصفة (يُدار من تبويب المنتجات الجاهزة).
                  </div>
                ) : (
                  <CostBreakdown
                    recipe={recipe}
                    sellingPrice={Number(p.price) || 0}
                    ingredients={ingredients}
                    preparations={preparations}
                  />
                )}

                <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                  <button
                    className="btn btn-gold btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => setRecipeEditingProd(p)}
                  >
                    {recipe.length === 0 ? 'إضافة وصفة ومقادير' : 'تعديل مقادير الوصفة'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* التبويب 4: المنتجات الجاهزة (بدون وصفة) */}
      {tab === 'finished' && (
        <div className="panel tbl-wrap">
          <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14 }}>
            يعرض هذا القسم المنتجات التي ليس لها وصفة مكونات (مثل المشروبات المعلّبة أو المياه). المنتجات ذات الوصفة يُحسب توفرها تلقائياً من المواد الخام ونصف المصنّعة.
          </p>
          {nonRecipeProducts.length === 0 ? (
            <div className="empty">جميع المنتجات الحالية مرتبطة بوصفات مكونات.</div>
          ) : (
            <ResponsiveTable>
              <thead>
                <tr>
                  <th>المنتج</th>
                  <th>المخزون الجاهز (قطع)</th>
                  <th>حد التنبيه</th>
                  <th>تعديل سريع</th>
                </tr>
              </thead>
              <tbody>
                {nonRecipeProducts.map((p) => (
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
                ))}
              </tbody>
            </ResponsiveTable>
          )}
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
              const sanitized = {
                ...edIng,
                packagePrice: Math.max(0, Number(edIng.packagePrice) || 0),
                packageSize: Math.max(0, Number(edIng.packageSize) || 0),
                stock: Math.max(0, Number(edIng.stock) || 0),
                minStock: Math.max(0, Number(edIng.minStock) || 0),
              }
              api.ingredients.save({ ...sanitized, costPerUnit: ingredientUnitCost(sanitized) })
              setEdIng(null)
            }}
          >
            <Field label="اسم المادة الخام (جبنة، كيري، بسكوت، قهوة...)">
              <input required value={edIng.name} onChange={setIng('name')} placeholder="مثلاً: جبنة ماسكربوني" />
            </Field>
            <div className="two compact-fields">
              <Field label="وحدة القياس الأساسية">
                <select value={edIng.unit} onChange={setIng('unit')}>
                  {UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </Field>
              <Field label="سعر العبوة الواحدة (ريال)">
                <input type="number" min="0" step="any" required placeholder="مثلاً: 40" value={edIng.packagePrice} onChange={setIng('packagePrice')} />
              </Field>
            </div>
            <div className="two compact-fields">
              <Field label={`حجم العبوة (${edIng.unit})`}>
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  required
                  placeholder="مثلاً: 500"
                  value={edIng.packageSize}
                  onChange={(e) => handlePkgSizeChange(e.target.value)}
                />
              </Field>
              <Field label="عدد العبوات المتوفرة">
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="مثلاً: 3"
                  value={pkgCount}
                  onChange={(e) => handlePkgCountChange(e.target.value)}
                />
              </Field>
            </div>
            <div className="two compact-fields">
              <Field label={`إجمالي المخزون (${edIng.unit})`}>
                <input type="number" min="0" step="any" required placeholder="مثلاً: 1500" value={edIng.stock} onChange={setIng('stock')} />
              </Field>
              <Field label={`حد التنبيه (${edIng.unit})`}>
                <input type="number" min="0" step="any" required placeholder="مثلاً: 200" value={edIng.minStock} onChange={setIng('minStock')} />
              </Field>
            </div>

            <div className="prep-cost-preview">
              <span>
                تكلفة الـ {edIng.unit}:{' '}
                <strong>{modalUnitCost.toFixed(4).replace(/\.?0+$/, '') || '0'} ريال</strong>
              </span>
              <span>
                إجمالي المخزون: <strong>{edIng.stock || 0} {edIng.unit}</strong>
              </span>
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
