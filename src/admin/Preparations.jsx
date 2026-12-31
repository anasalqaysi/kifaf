import { useState } from 'react'
import { useStore } from '../store.jsx'
import {
  UNITS,
  convertUnit,
  normalizeRecipe,
  prepBatchCost,
  prepUnitCost,
  roundQty,
} from '../utils/costing.js'
import { getMaxPrepBatches } from '../utils/inventory.js'
import { formatAmount } from '../utils/pricing.js'
import { Modal, Field } from './AdminShared.jsx'
import { RecipeEditor } from './RecipeEditor.jsx'
import { NumInput } from '../components/NumInput.jsx'

export function Preparations() {
  const { db, api, producePreparationBatch } = useStore()
  const [edPrep, setEdPrep] = useState(null)
  const [batchCounts, setBatchCounts] = useState({})
  const [saving, setSaving] = useState(false)

  const ingredients = db.ingredients || []
  const preparations = db.preparations || []

  const blankPrep = {
    name: '',
    yieldUnit: 'جرام',
    yieldAmount: '',
    stock: '',
    minStock: '',
    items: [],
  }

  const setField = (k) => (e) => {
    const val =
      e.target.type === 'number'
        ? (e.target.value === '' ? '' : Number(e.target.value))
        : e.target.value
    setEdPrep((prev) => ({ ...prev, [k]: val }))
  }

  const suggestYieldFromItems = () => {
    if (!edPrep) return
    const ingMap = new Map(ingredients.map((i) => [String(i.id), i]))
    const items = normalizeRecipe(edPrep.items || [])
    let sum = 0
    for (const item of items) {
      const ing = ingMap.get(item.id)
      const fromUnit = item.unit || ing?.unit || 'جرام'
      if (
        (edPrep.yieldUnit === 'جرام' || edPrep.yieldUnit === 'كجم') &&
        (fromUnit === 'جرام' || fromUnit === 'كجم')
      ) {
        sum += convertUnit(item.amount, fromUnit, edPrep.yieldUnit)
      } else if (
        (edPrep.yieldUnit === 'مل' || edPrep.yieldUnit === 'لتر') &&
        (fromUnit === 'مل' || fromUnit === 'لتر')
      ) {
        sum += convertUnit(item.amount, fromUnit, edPrep.yieldUnit)
      } else if (fromUnit === edPrep.yieldUnit) {
        sum += Number(item.amount) || 0
      }
    }
    if (sum > 0) {
      setEdPrep((prev) => ({ ...prev, yieldAmount: roundQty(sum) }))
    }
  }

  const modalBatchCost = edPrep ? prepBatchCost(edPrep, ingredients) : 0
  const modalUnitCost = edPrep ? prepUnitCost(edPrep, ingredients) : 0

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>
          الخلطات والمواد نصف المصنّعة (مثل كريمة التراميسو والصوصات) تُحضّر من المواد الخام ولها مخزون وتكلفة دقيقة بالجرام أو الحبة.
        </p>
        <button className="btn btn-gold btn-sm" onClick={() => setEdPrep(blankPrep)}>
          + مادة نصف مصنّعة جديدة
        </button>
      </div>

      {preparations.length === 0 ? (
        <div className="panel empty">
          لا توجد مواد نصف مصنّعة بعد. أضف أول خلطة (مثل كريمة تراميسو) واربطها بموادها الخام.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 18 }}>
          {preparations.map((prep) => {
            const stock = Number(prep.stock) || 0
            const min = Number(prep.minStock) || 0
            const isOut = stock <= 0
            const isLow = stock <= min
            const batchCost = prepBatchCost(prep, ingredients)
            const unitCost = prepUnitCost(prep, ingredients)
            const { maxServings: maxBatches } = getMaxPrepBatches(prep, ingredients)
            const customBatches = Math.max(1, Number(batchCounts[prep.id]) || 1)

            return (
              <div className="panel prep-card" key={prep.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <h3 style={{ fontSize: 18, marginBottom: 4 }}>{prep.name}</h3>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      الدفعة الواحدة تنتج: <strong style={{ color: 'var(--cream)' }}>{prep.yieldAmount} {prep.yieldUnit}</strong>
                    </div>
                  </div>
                  {isOut ? (
                    <span className="tag-err">نفد المخزون</span>
                  ) : isLow ? (
                    <span className="tag-warn">مخزون منخفض</span>
                  ) : (
                    <span className="tag-ok">متوفر</span>
                  )}
                </div>

                <div className="prep-metrics">
                  <div>
                    <span>المخزون المتاح</span>
                    <b>{stock} {prep.yieldUnit}</b>
                  </div>
                  <div>
                    <span>تكلفة الدفعة</span>
                    <b>{formatAmount(batchCost)} ريال</b>
                  </div>
                  <div>
                    <span>تكلفة الـ {prep.yieldUnit}</span>
                    <b>{unitCost.toFixed(4).replace(/\.?0+$/, '') || '0'} ريال</b>
                  </div>
                </div>

                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  تكفي المواد الخام لتحضير <strong style={{ color: 'var(--gold-2)' }}>{maxBatches}</strong> دفعة
                  {' · '}حد التنبيه: {min} {prep.yieldUnit}
                </div>

                <div className="prep-produce-bar">
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    disabled={maxBatches < 1}
                    onClick={() => producePreparationBatch(prep.id, 1)}
                  >
                    تحضير دفعة (+{prep.yieldAmount} {prep.yieldUnit})
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={maxBatches < 2}
                    onClick={() => producePreparationBatch(prep.id, 2)}
                  >
                    ×2
                  </button>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <NumInput
                      min="1"
                      step="1"
                      style={{ width: 64, padding: '6px 8px' }}
                      value={customBatches}
                      onChange={(e) => setBatchCounts((prev) => ({ ...prev, [prep.id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={maxBatches < customBatches}
                      onClick={() => producePreparationBatch(prep.id, customBatches)}
                    >
                      تحضير
                    </button>
                  </div>
                </div>

                <div className="actions" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => setEdPrep(prep)}>
                    تعديل المقادير والبيانات
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => confirm(`حذف المادة نصف المصنّعة ${prep.name}؟`) && api.preparations.remove(prep.id)}
                  >
                    حذف
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {edPrep && (
        <Modal
          title={edPrep.id ? `تعديل نصف مصنّع: ${edPrep.name}` : 'مادة نصف مصنّعة جديدة'}
          onClose={() => !saving && setEdPrep(null)}
        >
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              if (saving) return
              setSaving(true)
              try {
                const res = await api.preparations.save({
                  ...edPrep,
                  yieldAmount: Math.max(0, Number(edPrep.yieldAmount) || 0),
                  stock: Math.max(0, Number(edPrep.stock) || 0),
                  minStock: Math.max(0, Number(edPrep.minStock) || 0),
                })
                if (res?.ok !== false) setEdPrep(null)
              } finally {
                setSaving(false)
              }
            }}
          >
            <Field label="اسم الخليط / المادة نصف المصنّعة">
              <input required value={edPrep.name} onChange={setField('name')} placeholder="مثلاً: كريمة تراميسو" />
            </Field>

            <div className="two compact-fields">
              <Field label="وحدة الناتج">
                <select value={edPrep.yieldUnit} onChange={setField('yieldUnit')}>
                  {UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </Field>
              <Field label={`كمية الناتج للدفعة (${edPrep.yieldUnit})`}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <NumInput min="0.001" step="any" required placeholder="مثلاً: 1000" value={edPrep.yieldAmount} onChange={setField('yieldAmount')} />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={suggestYieldFromItems} title="حساب تلقائي من مجموع المكونات">
                    جمع
                  </button>
                </div>
              </Field>
            </div>

            <div className="two compact-fields">
              <Field label={`المخزون الحالي (${edPrep.yieldUnit})`}>
                <NumInput min="0" step="any" required placeholder="0" value={edPrep.stock} onChange={setField('stock')} />
              </Field>
              <Field label={`حد التنبيه (${edPrep.yieldUnit})`}>
                <NumInput min="0" step="any" required placeholder="مثلاً: 200" value={edPrep.minStock} onChange={setField('minStock')} />
              </Field>
            </div>

            <div className="prep-cost-preview">
              <span>تكلفة الدفعة: <strong>{formatAmount(modalBatchCost)} ريال</strong></span>
              <span>تكلفة الـ {edPrep.yieldUnit}: <strong>{modalUnitCost.toFixed(4).replace(/\.?0+$/, '') || '0'} ريال</strong></span>
            </div>

            <RecipeEditor
              recipe={edPrep.items || []}
              allowPreps={false}
              title="مكونات الخليط (مواد خام)"
              subtitle="أضف المواد الخام المطلوبة لتحضير دفعة واحدة من هذا الخليط."
              onChange={(items) => setEdPrep((prev) => ({ ...prev, items }))}
            />

            <div className="actions" style={{ marginTop: 14 }}>
              <button className="btn btn-gold" type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ المادة نصف المصنّعة'}</button>
              <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => setEdPrep(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
