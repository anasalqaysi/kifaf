import { useState } from 'react'
import { useStore } from '../store.jsx'
import { UNITS, ingredientUnitCost, roundQty } from '../utils/costing.js'
import { formatAmount } from '../utils/pricing.js'
import { ResponsiveTable } from '../components/ResponsiveTable.jsx'
import { NumInput } from '../components/NumInput.jsx'
import { Modal, Field, Head } from './AdminShared.jsx'
import { Preparations } from './Preparations.jsx'
import { RecipesManager } from './RecipesManager.jsx'

export function Inventory() {
  const { db, api } = useStore()
  const [tab, setTab] = useState('ingredients') // 'ingredients' | 'preparations' | 'recipes'
  const [edIng, setEdIng] = useState(null)
  const [pkgCount, setPkgCount] = useState('')
  const [stockDrafts, setStockDrafts] = useState({})
  const [saving, setSaving] = useState(false)

  const commitStock = async (ing) => {
    const raw = stockDrafts[ing.id]
    if (raw === undefined) return
    setStockDrafts((prev) => {
      const next = { ...prev }
      delete next[ing.id]
      return next
    })
    if (raw === '') return
    const nextStock = Math.max(0, Number(raw) || 0)
    if (nextStock !== (Number(ing.stock) || 0)) {
      await api.ingredients.save({ ...ing, stock: nextStock })
    }
  }

  const ingredients = db.ingredients || []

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
                        <NumInput
                          min="0"
                          step="any"
                          style={{ width: 96 }}
                          value={stockDrafts[ing.id] !== undefined ? stockDrafts[ing.id] : ing.stock}
                          onChange={(e) => setStockDrafts((prev) => ({ ...prev, [ing.id]: e.target.value }))}
                          onBlur={() => commitStock(ing)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              e.currentTarget.blur()
                            }
                          }}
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

      {/* التبويب 3: مكتبة الوصفات والتكاليف المستقلة */}
      {tab === 'recipes' && <RecipesManager />}

      {/* مودال مادة خام جديدة / تعديل */}
      {edIng && (
        <Modal
          title={edIng.id ? `تعديل مادة خام: ${edIng.name}` : 'إضافة مادة خام جديدة إلى المخزون'}
          onClose={() => !saving && setEdIng(null)}
        >
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              if (saving) return
              setSaving(true)
              try {
                const sanitized = {
                  ...edIng,
                  packagePrice: Math.max(0, Number(edIng.packagePrice) || 0),
                  packageSize: Math.max(0, Number(edIng.packageSize) || 0),
                  stock: Math.max(0, Number(edIng.stock) || 0),
                  minStock: Math.max(0, Number(edIng.minStock) || 0),
                }
                const res = await api.ingredients.save({ ...sanitized, costPerUnit: ingredientUnitCost(sanitized) })
                if (res?.ok !== false) setEdIng(null)
              } finally {
                setSaving(false)
              }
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
                <NumInput min="0" step="any" required placeholder="مثلاً: 40" value={edIng.packagePrice} onChange={setIng('packagePrice')} />
              </Field>
            </div>
            <div className="two compact-fields">
              <Field label={`حجم العبوة (${edIng.unit})`}>
                <NumInput
                  min="0.001"
                  step="any"
                  required
                  placeholder="مثلاً: 500"
                  value={edIng.packageSize}
                  onChange={(e) => handlePkgSizeChange(e.target.value)}
                />
              </Field>
              <Field label="عدد العبوات المتوفرة">
                <NumInput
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
                <NumInput min="0" step="any" required placeholder="مثلاً: 1500" value={edIng.stock} onChange={setIng('stock')} />
              </Field>
              <Field label={`حد التنبيه (${edIng.unit})`}>
                <NumInput min="0" step="any" required placeholder="مثلاً: 200" value={edIng.minStock} onChange={setIng('minStock')} />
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
              <button className="btn btn-gold" type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ المادة الخام'}</button>
              <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => setEdIng(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
