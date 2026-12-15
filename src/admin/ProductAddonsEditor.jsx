import { useStore } from '../store.jsx'
import { UNITS } from '../utils/costing.js'
import { uid } from '../store/helpers.js'
import { NumInput } from '../components/NumInput.jsx'

/**
 * محرر لستة الإضافات والخيارات حسب طلب الزبون داخل المنتج
 * يدعم: اسم الإضافة + سعر إضافي (أو مجاني) + إجباري/اختياري + ربط اختياري بالمخزون
 */
export function ProductAddonsEditor({ addons = [], onChange }) {
  const { db } = useStore()
  const ingredients = db.ingredients || []
  const preparations = db.preparations || []

  const addAddon = () => {
    onChange([
      ...(addons || []),
      {
        id: uid(),
        name: '',
        price: 0,
        required: false,
        linkType: 'none',
        linkId: '',
        linkAmount: 0,
        linkUnit: 'جرام',
      },
    ])
  }

  const updateAddon = (idx, patch) => {
    const next = [...(addons || [])]
    next[idx] = { ...next[idx], ...patch }
    onChange(next)
  }

  const removeAddon = (idx) => {
    onChange((addons || []).filter((_, i) => i !== idx))
  }

  return (
    <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
        <div>
          <h4 style={{ fontSize: 15, margin: 0 }}>إضافات وخيارات العميل</h4>
          <p style={{ fontSize: 12, color: 'var(--muted)', margin: '2px 0 0' }}>
            أضف خيارات مجانية أو مدفوعة (إجبارية أو اختيارية) مع إمكانية ربطها بالمخزون للخصم التلقائي.
          </p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={addAddon}>
          + إضافة خيار
        </button>
      </div>

      {(!addons || addons.length === 0) ? (
        <div style={{ fontSize: 12, color: 'var(--muted)', padding: '10px 12px', background: 'var(--card-2)', borderRadius: 10, border: '1px dashed var(--line)' }}>
          لا توجد إضافات مخصصة لهذا المنتج حالياً.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {addons.map((addon, idx) => {
            const linkList = addon.linkType === 'prep' ? preparations : ingredients
            return (
              <div
                key={addon.id || idx}
                style={{
                  padding: 12,
                  background: 'var(--card-2)',
                  borderRadius: 10,
                  border: '1px solid var(--line)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px auto auto', gap: 8, alignItems: 'center' }}>
                  <input
                    required
                    placeholder="اسم الإضافة (مثال: صوص كراميل، حليب شوفان)"
                    value={addon.name || ''}
                    onChange={(e) => updateAddon(idx, { name: e.target.value })}
                  />
                  <NumInput
                    min="0"
                    step="0.5"
                    placeholder="السعر"
                    title="السعر الإضافي بالريال (0 = مجاني)"
                    value={addon.price ?? 0}
                    onChange={(e) => updateAddon(idx, { price: Math.max(0, Number(e.target.value) || 0) })}
                  />
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 12,
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                      color: addon.required ? 'var(--gold-2)' : 'var(--muted)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(addon.required)}
                      onChange={(e) => updateAddon(idx, { required: e.target.checked })}
                    />
                    إجباري
                  </label>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => removeAddon(idx)}
                    aria-label="حذف الإضافة"
                  >
                    ×
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: addon.linkType === 'none' ? '1fr' : '130px 1fr 85px 85px', gap: 8, alignItems: 'center' }}>
                  <select
                    value={addon.linkType || 'none'}
                    onChange={(e) => {
                      const nextType = e.target.value
                      const firstItem = nextType === 'prep' ? preparations[0] : nextType === 'ingredient' ? ingredients[0] : null
                      updateAddon(idx, {
                        linkType: nextType,
                        linkId: firstItem ? firstItem.id : '',
                        linkAmount: nextType === 'none' ? 0 : (addon.linkAmount || 1),
                        linkUnit: firstItem ? (firstItem.yieldUnit || firstItem.unit || 'جرام') : '',
                      })
                    }}
                  >
                    <option value="none">بدون ربط بالمخزون</option>
                    <option value="ingredient">خصم من مادة خام</option>
                    <option value="prep">خصم من نصف مصنّعة</option>
                  </select>

                  {addon.linkType !== 'none' && (
                    <>
                      <select
                        value={addon.linkId || ''}
                        onChange={(e) => {
                          const chosen = linkList.find((x) => String(x.id) === String(e.target.value))
                          updateAddon(idx, {
                            linkId: e.target.value,
                            linkUnit: chosen ? (chosen.yieldUnit || chosen.unit || 'جرام') : addon.linkUnit,
                          })
                        }}
                      >
                        <option value="">-- اختر الصنف --</option>
                        {linkList.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} ({item.yieldUnit || item.unit})
                          </option>
                        ))}
                      </select>
                      <NumInput
                        min="0"
                        step="any"
                        placeholder="الكمية"
                        value={addon.linkAmount ?? ''}
                        onChange={(e) => updateAddon(idx, { linkAmount: Math.max(0, Number(e.target.value) || 0) })}
                      />
                      <select
                        value={addon.linkUnit || 'جرام'}
                        onChange={(e) => updateAddon(idx, { linkUnit: e.target.value })}
                      >
                        {UNITS.map((u) => (
                          <option key={u} value={u}>{u}</option>
                        ))}
                      </select>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
