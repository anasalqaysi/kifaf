import { useState } from 'react'
import { useStore } from '../store.jsx'
import { UNITS } from '../utils/costing.js'
import { uid } from '../store/helpers.js'
import { uploadProductImage } from '../utils/imageUpload.js'
import { supabase, isSupabaseConfigured } from '../supabase.js'
import { NumInput } from '../components/NumInput.jsx'

/**
 * محرر لستة الإضافات والخيارات حسب طلب الزبون داخل المنتج
 * يدعم: اسم الإضافة + سعر إضافي (أو مجاني) + إجباري/اختيار واحد + صورة خاصة للخيار + ربط اختياري بالمخزون
 */
export function ProductAddonsEditor({ addons = [], onChange }) {
  const { db, notify } = useStore()
  const [uploadingIdx, setUploadingIdx] = useState(null)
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
        singleSelect: false,
        img: '',
        linkType: 'none',
        linkId: '',
        linkAmount: 0,
        linkUnit: 'جرام',
      },
    ])
  }

  const handleAddonImageUpload = async (idx, file) => {
    if (!file) return
    setUploadingIdx(idx)
    try {
      const url = await uploadProductImage(file, { supabase, isSupabaseConfigured })
      updateAddon(idx, { img: url })
    } catch (err) {
      notify?.(err?.message || 'تعذر رفع صورة الخيار')
    } finally {
      setUploadingIdx(null)
    }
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
        <div className="addon-editor-list">
          {addons.map((addon, idx) => {
            const linkList = addon.linkType === 'prep' ? preparations : ingredients
            return (
              <div key={addon.id || idx} className="addon-editor-card">
                <div className="addon-editor-main">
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
                  <button
                    type="button"
                    className="btn btn-danger addon-editor-del"
                    onClick={() => removeAddon(idx)}
                    aria-label="حذف الإضافة"
                    title="حذف الإضافة"
                  >
                    ×
                  </button>
                </div>

                <div className="addon-editor-opts">
                  <div className="addon-editor-checks">
                    <label className={`addon-editor-check${addon.required ? ' on' : ''}`}>
                      <input
                        type="checkbox"
                        checked={Boolean(addon.required)}
                        onChange={(e) => updateAddon(idx, { required: e.target.checked })}
                      />
                      <span>إجباري</span>
                    </label>
                    {addon.required && (
                      <label className={`addon-editor-check${addon.singleSelect ? ' on' : ''}`}>
                        <input
                          type="checkbox"
                          checked={Boolean(addon.singleSelect)}
                          onChange={(e) => updateAddon(idx, { singleSelect: e.target.checked })}
                        />
                        <span>اختيار واحد فقط (مثل الأحجام)</span>
                      </label>
                    )}
                  </div>

                  <div className="addon-editor-img-row">
                    {addon.img && (
                      <img
                        src={addon.img}
                        alt=""
                        style={{ width: 32, height: 32, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--line)' }}
                      />
                    )}
                    <label className="btn btn-ghost btn-xs" style={{ margin: 0, cursor: 'pointer' }}>
                      {uploadingIdx === idx ? 'جاري الرفع…' : addon.img ? 'تغيير الصورة' : '+ صورة للخيار'}
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        disabled={uploadingIdx === idx}
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          e.target.value = ''
                          handleAddonImageUpload(idx, file)
                        }}
                      />
                    </label>
                    {addon.img && (
                      <button
                        type="button"
                        className="btn btn-danger btn-xs"
                        onClick={() => updateAddon(idx, { img: '' })}
                      >
                        حذف الصورة
                      </button>
                    )}
                  </div>
                </div>

                <div className={`addon-editor-stock${addon.linkType !== 'none' ? ' linked' : ''}`}>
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
