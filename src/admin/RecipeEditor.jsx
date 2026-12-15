import { useState, useMemo } from 'react'
import { useStore } from '../store.jsx'
import { I } from '../components/icons.jsx'
import {
  buildCostTree,
  convertUnit,
  getCompatibleUnits,
  normalizeRecipe,
  roundQty,
} from '../utils/costing.js'
import { getMaxServings } from '../utils/inventory.js'
import { formatAmount } from '../utils/pricing.js'
import { CostBreakdown } from './CostBreakdown.jsx'
import { NumInput } from '../components/NumInput.jsx'

/**
 * محرر وصفات موحّد: يدعم المواد الخام فقط (للخلطات نصف المصنّعة) أو الخام + نصف المصنّعة (للمنتجات)
 */
export function RecipeEditor({
  recipe = [],
  onChange,
  allowPreps = true,
  sellingPrice = null,
  title = 'وصفة المكونات',
  subtitle = '',
}) {
  const { db } = useStore()
  const ingredients = useMemo(() => db.ingredients || [], [db.ingredients])
  const preparations = useMemo(() => db.preparations || [], [db.preparations])

  const normalized = useMemo(() => normalizeRecipe(recipe), [recipe])
  const [selectedKey, setSelectedKey] = useState('')
  const [newAmount, setNewAmount] = useState('')
  const [newUnit, setNewUnit] = useState('')

  const existingKeys = useMemo(
    () => new Set(normalized.map((r) => `${r.type}:${r.id}`)),
    [normalized]
  )

  const availableIngs = ingredients.filter((i) => !existingKeys.has(`ingredient:${i.id}`))
  const availablePreps = allowPreps
    ? preparations.filter((p) => !existingKeys.has(`prep:${p.id}`))
    : []

  const selectedEntry = useMemo(() => {
    if (!selectedKey) return null
    const [type, id] = selectedKey.split(':')
    if (type === 'prep') {
      const prep = preparations.find((p) => String(p.id) === id)
      return prep ? { type: 'prep', id: String(prep.id), unit: prep.yieldUnit || 'جرام' } : null
    }
    const ing = ingredients.find((i) => String(i.id) === id)
    return ing ? { type: 'ingredient', id: String(ing.id), unit: ing.unit || 'جرام' } : null
  }, [selectedKey, ingredients, preparations])

  const selectedUnits = selectedEntry ? getCompatibleUnits(selectedEntry.unit) : ['جرام']

  const handleSelectChange = (val) => {
    setSelectedKey(val)
    if (!val) {
      setNewUnit('')
      return
    }
    const [type, id] = val.split(':')
    if (type === 'prep') {
      const prep = preparations.find((p) => String(p.id) === id)
      setNewUnit(prep?.yieldUnit || 'جرام')
    } else {
      const ing = ingredients.find((i) => String(i.id) === id)
      setNewUnit(ing?.unit || 'جرام')
    }
  }

  const addItem = () => {
    if (!selectedEntry || !newAmount || Number(newAmount) <= 0) return
    const item = {
      type: selectedEntry.type,
      id: selectedEntry.id,
      amount: Number(newAmount),
      unit: newUnit || selectedEntry.unit,
    }
    onChange([...normalized, item])
    setSelectedKey('')
    setNewAmount('')
    setNewUnit('')
  }

  const updateItem = (type, id, patch) => {
    onChange(
      normalized.map((r) => (r.type === type && r.id === id ? { ...r, ...patch } : r))
    )
  }

  const removeItem = (type, id) => {
    onChange(normalized.filter((r) => !(r.type === type && r.id === id)))
  }

  const costTree = useMemo(
    () => buildCostTree(normalized, { ingredients, preparations }),
    [normalized, ingredients, preparations]
  )

  const servingsInfo = normalized.length
    ? getMaxServings(normalized, ingredients, allowPreps ? preparations : [])
    : null
  const maxPossible = servingsInfo ? servingsInfo.maxServings : null
  const limitingIngredient = servingsInfo ? servingsInfo.limitingIngredient : null

  const shortItemNames = useMemo(() => {
    const names = []
    for (const item of normalized) {
      if (item.amount <= 0) continue
      const isPrep = item.type === 'prep'
      const source = isPrep
        ? preparations.find((p) => String(p.id) === item.id)
        : ingredients.find((i) => String(i.id) === item.id)
      const stockUnit = isPrep ? (source?.yieldUnit || 'جرام') : (source?.unit || 'جرام')
      const need = convertUnit(item.amount, item.unit || stockUnit, stockUnit)
      const available = Number(source?.stock) || 0
      if (need > available) {
        names.push(source?.name || 'مكون غير معروف')
      }
    }
    return names
  }, [normalized, ingredients, preparations])

  return (
    <div className="recipe-section">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h4 style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--gold-2)' }}>
          {I.scale} {title}
        </h4>
        {maxPossible !== null && (
          <span className={maxPossible > 0 ? 'tag-ok' : 'tag-err'}>
            {allowPreps ? `يكفي المخزون لتحضير: ${maxPossible} قطعة` : `يكفي المخزون لتحضير: ${maxPossible} دفعة`}
          </span>
        )}
      </div>

      {shortItemNames.length > 0 && (
        <div
          style={{
            marginTop: 8,
            padding: '8px 12px',
            borderRadius: 10,
            background: 'rgba(198, 40, 40, 0.08)',
            border: '1px solid rgba(198, 40, 40, 0.3)',
            color: '#b71c1c',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          المكونات غير الكافية في المخزون: {shortItemNames.join('، ')}
        </div>
      )}

      {subtitle && (
        <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 10px' }}>
          {subtitle}
        </p>
      )}

      {normalized.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--muted)', padding: '8px 0' }}>
          لا توجد مكونات مضافة بعد.
        </div>
      ) : (
        <div className="recipe-list">
          {normalized.map((item, idx) => {
            const isPrep = item.type === 'prep'
            const source = isPrep
              ? preparations.find((p) => String(p.id) === item.id)
              : ingredients.find((i) => String(i.id) === item.id)
            const stockUnit = isPrep ? (source?.yieldUnit || 'جرام') : (source?.unit || 'جرام')
            const compatible = getCompatibleUnits(stockUnit)
            const currentUnit = item.unit || stockUnit
            const costLine = costTree.items[idx]
            const rawAmount = recipe.find(
              (r) => (r.type === 'prep' ? 'prep' : 'ingredient') === item.type && String(r.id || r.ingredientId || '') === item.id
            )?.amount
            const availableStock = Number(source?.stock) || 0
            const needInStockUnit = item.amount > 0 ? convertUnit(item.amount, currentUnit, stockUnit) : 0
            const rowPossible = needInStockUnit > 0 ? Math.floor(availableStock / needInStockUnit) : Infinity
            const isShort = needInStockUnit > 0 && availableStock < needInStockUnit
            const shortage = isShort ? roundQty(needInStockUnit - availableStock) : 0
            const isLimiting =
              !isShort &&
              maxPossible > 0 &&
              limitingIngredient &&
              limitingIngredient.type === item.type &&
              String(limitingIngredient.id) === String(item.id)

            return (
              <div
                className="recipe-row"
                key={`${item.type}:${item.id}`}
                style={
                  isShort
                    ? {
                        borderColor: 'rgba(198, 40, 40, 0.45)',
                        background: 'rgba(198, 40, 40, 0.06)',
                      }
                    : undefined
                }
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 14 }}>{source?.name || 'مكون غير معروف'}</strong>
                    {isPrep && <span className="tag-warn" style={{ fontSize: 11 }}>نصف مصنّع</span>}
                    {isShort && (
                      <span className="tag-err" style={{ fontSize: 11 }}>
                        غير كافٍ (ناقص {formatAmount(shortage)} {stockUnit})
                      </span>
                    )}
                    {isLimiting && (
                      <span className="tag-warn" style={{ fontSize: 11 }}>
                        الأقل توفراً (يكفي لـ {rowPossible})
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: isShort ? '#b71c1c' : 'var(--muted)' }}>
                    المتوفر بالمخزون: {formatAmount(availableStock)} {stockUnit}
                    {costLine ? ` · التكلفة: ${formatAmount(costLine.cost)} ريال` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <NumInput
                    min="0.001"
                    step="any"
                    style={{ width: 85, padding: '6px 8px' }}
                    value={rawAmount === '' ? '' : item.amount}
                    onChange={(e) => updateItem(item.type, item.id, { amount: e.target.value === '' ? '' : Number(e.target.value) })}
                  />
                  {compatible.length > 1 ? (
                    <select
                      className="unit-select"
                      value={currentUnit}
                      onChange={(e) => updateItem(item.type, item.id, { unit: e.target.value })}
                    >
                      {compatible.map((u) => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>
                  ) : (
                    <span style={{ fontSize: 13, color: 'var(--muted)' }}>{currentUnit}</span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  style={{ padding: '4px 10px' }}
                  onClick={() => removeItem(item.type, item.id)}
                  title="حذف هذا المكون"
                >
                  ✕
                </button>
              </div>
            )
          })}
        </div>
      )}

      {(availableIngs.length > 0 || availablePreps.length > 0) && (
        <div className="recipe-add-box">
          <div>
            <label style={{ fontSize: 12 }}>{allowPreps ? 'اختر مادة خام أو خليط نصف مصنّع' : 'اختر مادة خام'}</label>
            <select value={selectedKey} onChange={(e) => handleSelectChange(e.target.value)}>
              <option value="">-- اختر من المخزون --</option>
              {availablePreps.length > 0 && (
                <optgroup label="المواد نصف المصنّعة (الخلطات)">
                  {availablePreps.map((p) => (
                    <option key={p.id} value={`prep:${p.id}`}>
                      {p.name} ({p.yieldUnit})
                    </option>
                  ))}
                </optgroup>
              )}
              {availableIngs.length > 0 && (
                <optgroup label="المواد الخام">
                  {availableIngs.map((i) => (
                    <option key={i.id} value={`ingredient:${i.id}`}>
                      {i.name} ({i.unit})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 12 }}>الكمية</label>
              <NumInput
                min="0.001"
                step="any"
                placeholder="مثلاً: 80"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
              />
            </div>
            {selectedEntry && selectedUnits.length > 1 && (
              <div>
                <label style={{ fontSize: 12 }}>الوحدة</label>
                <select
                  className="unit-select"
                  value={newUnit || selectedEntry.unit}
                  onChange={(e) => setNewUnit(e.target.value)}
                >
                  {selectedUnits.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!selectedEntry || !newAmount || Number(newAmount) <= 0}
            onClick={addItem}
          >
            + إضافة للوصفة
          </button>
        </div>
      )}

      {normalized.length > 0 && (
        <CostBreakdown
          recipe={normalized}
          sellingPrice={sellingPrice}
          ingredients={ingredients}
          preparations={allowPreps ? preparations : []}
        />
      )}
    </div>
  )
}
