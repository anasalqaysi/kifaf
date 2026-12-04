import { useState, useMemo } from 'react'
import { buildCostTree } from '../utils/costing.js'
import { formatAmount } from '../utils/pricing.js'

/**
 * عرض شجرة التكلفة التفصيلية لوصفة منتج (مواد خام + خلطات نصف مصنّعة مع تفصيل الخامات بداخلها)
 */
export function CostBreakdown({ recipe = [], sellingPrice = null, ingredients = [], preparations = [], defaultExpanded = false }) {
  const [expanded, setExpanded] = useState({})
  const tree = useMemo(
    () => buildCostTree(recipe, { ingredients, preparations }),
    [recipe, ingredients, preparations]
  )

  if (tree.items.length === 0) return null

  const toggle = (key) => setExpanded((prev) => ({ ...prev, [key]: !(prev[key] ?? defaultExpanded) }))

  const hasPrice = typeof sellingPrice === 'number' && sellingPrice > 0
  const profit = hasPrice ? sellingPrice - tree.totalCost : 0
  const marginPct = hasPrice ? Math.round((profit / sellingPrice) * 100) : 0

  return (
    <div className="cost-tree">
      <div className="cost-tree-summary">
        <div>
          <span className="cost-tree-label">التكلفة الإجمالية للوصفة</span>
          <strong className="cost-tree-total">{formatAmount(tree.totalCost)} ريال</strong>
        </div>
        {hasPrice && (
          <div style={{ textAlign: 'left' }}>
            <span className="cost-tree-label">الربح التقديري (سعر البيع {formatAmount(sellingPrice)})</span>
            <strong style={{ color: profit >= 0 ? 'var(--green)' : 'var(--red)', fontSize: 14 }}>
              {formatAmount(profit)} ريال ({marginPct}%)
            </strong>
          </div>
        )}
      </div>

      <div className="cost-tree-list">
        {tree.items.map((item, idx) => {
          const key = `${item.type}:${item.id}:${idx}`
          const isPrep = item.type === 'prep'
          const isOpen = expanded[key] ?? defaultExpanded
          return (
            <div key={key} className="cost-tree-item">
              <div className="cost-tree-row">
                <div className="cost-tree-name">
                  {isPrep ? (
                    <button
                      type="button"
                      className="cost-tree-toggle"
                      onClick={() => toggle(key)}
                      aria-expanded={isOpen}
                    >
                      <span>{isOpen ? '▾' : '◂'}</span>
                      <strong>{item.name}</strong>
                      <span className="tag-warn" style={{ fontSize: 11 }}>خليط نصف مصنّع</span>
                    </button>
                  ) : (
                    <span>{item.name}</span>
                  )}
                  <span className="cost-tree-qty">
                    {item.amount} {item.unit}
                  </span>
                </div>
                <strong className="cost-tree-amount">{formatAmount(item.cost)} ريال</strong>
              </div>

              {isPrep && isOpen && item.children.length > 0 && (
                <div className="cost-tree-children">
                  {item.children.map((child, cIdx) => (
                    <div key={`${child.id}:${cIdx}`} className="cost-tree-child-row">
                      <span>
                        {child.name} ({child.amount} {child.unit})
                      </span>
                      <span>{formatAmount(child.cost)} ريال</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
