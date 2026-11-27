import { useState, useMemo } from 'react'
import { useStore, money } from '../store.jsx'
import { calculateRecipeConsumption, getMaxServings } from '../utils/inventory.js'
import { I } from '../components/icons.jsx'
import { ResponsiveTable } from '../components/ResponsiveTable.jsx'
import { Modal, Field, Head } from './AdminShared.jsx'
import { RecipeModal } from './Products.jsx'

export function Inventory() {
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
          ['calculator', 'حاسبة الاستهلاك'],
          ['ingredients', 'المواد الخام'],
          ['recipes', 'الوصفات'],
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
                        <span className="tag-ok">متوفر</span>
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
          </ResponsiveTable>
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
                تعديل مقادير هذه الوصفة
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
                    {simConsumption?.isAllSufficient ?'المخزون كافٍ بالكامل' : 'يوجد نقص في المواد الخام'}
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
                    <ResponsiveTable>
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
                                <span className="tag-ok">كافٍ</span>
                              ) : (
                                <span className="tag-err">
                                  عجز {item.shortage} {item.unit}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </ResponsiveTable>
                  </div>

                  {/* إجراءات الخصم والإنتاج المباشرة */}
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', background: 'var(--card-2)', padding: 16, borderRadius: 14, border: '1px solid var(--line)' }}>
                    <button
                      className="btn btn-gold"
                      disabled={!simConsumption?.isAllSufficient}
                      onClick={() => produceProductBatch(selectedProd.id, simQty)}
                    >
                      تحضير {simQty} قطعة للمخزون
                    </button>
                    <button
                      className="btn btn-ghost"
                      disabled={!simConsumption?.isAllSufficient}
                      onClick={() => confirm(`هل تريد خصم استهلاك ${simQty} من ${selectedProd.name} من مخزون المواد الخام مباشرة؟`) && consumeIngredientsDirectly(selectedProd.id, simQty)}
                    >
                      خصم المكونات فقط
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 20 }}>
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
          <ResponsiveTable>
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
          </ResponsiveTable>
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
            <div className="two compact-fields">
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
            <div className="two compact-fields">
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
