import { useState } from 'react'
import { useStore, money } from '../store.jsx'
import { ResponsiveTable } from '../components/ResponsiveTable.jsx'
import { NumInput } from '../components/NumInput.jsx'
import { Modal, Field, Head, Switch } from './AdminShared.jsx'

export function Coupons() {
  const { db, api } = useStore()
  const [ed, setEd] = useState(null)
  const [saving, setSaving] = useState(false)
  const [nowMs] = useState(() => Date.now())
  const blank = { code: '', type: 'percent', value: 10, minOrder: 0, maxUses: '', expiresAt: '', onePerCustomer: false, active: true, uses: 0 }

  const toDateInput = (iso) => {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    const pad = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }

  return (
    <>
      <Head title="الكوبونات"><button className="btn btn-gold btn-sm" onClick={() => setEd(blank)}>+ كوبون جديد</button></Head>
      <div className="panel tbl-wrap"><ResponsiveTable>
        <thead><tr><th>الكود</th><th>الخصم</th><th>حد أدنى</th><th>الاستخدام</th><th>الصلاحية</th><th>فعّال</th><th></th></tr></thead>
        <tbody>{db.coupons.map((c) => {
          const isExpired = Boolean(c.expiresAt && new Date(c.expiresAt).getTime() <= nowMs)
          return (
          <tr key={c.id}>
            <td><b style={{ letterSpacing: 1 }}>{c.code}</b></td>
            <td>{c.type === 'percent' ? `${c.value}%` : money(c.value)}</td>
            <td>{money(c.minOrder)}</td>
            <td>{c.maxUses ? `${c.uses} / ${c.maxUses}` : c.uses}</td>
            <td>
              {c.expiresAt ? (
                <span className={isExpired ? 'tag-err' : ''}>
                  {new Date(c.expiresAt).toLocaleDateString('ar-SA-u-nu-latn', { dateStyle: 'medium' })}
                </span>
              ) : 'مفتوحة'}
            </td>
            <td><Switch on={c.active} onChange={(v) => api.coupons.save({ ...c, active: v })} /></td>
            <td className="actions"><button className="btn btn-ghost btn-sm" onClick={() => setEd({ ...c, expiresAt: toDateInput(c.expiresAt) })}>تعديل</button>
              <button className="btn btn-danger btn-sm" onClick={() => confirm(`هل أنت متأكد من حذف الكوبون "${c.code}"؟`) && api.coupons.remove(c.id)}>حذف</button></td>
          </tr>
          )
        })}</tbody>
      </ResponsiveTable></div>
      {ed && (
        <Modal title={ed.id ? 'تعديل كوبون' : 'كوبون جديد'} onClose={() => !saving && setEd(null)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              if (saving) return
              setSaving(true)
              try {
                const expiresAt = ed.expiresAt ? new Date(`${ed.expiresAt}T23:59:59`).toISOString() : null
                const res = await api.coupons.save({
                  ...ed,
                  code: ed.code.trim().toUpperCase(),
                  value: ed.type === 'percent' ? Math.min(100, Math.max(0, Number(ed.value) || 0)) : Math.max(0, Number(ed.value) || 0),
                  expiresAt,
                })
                if (res?.ok !== false) setEd(null)
              } finally {
                setSaving(false)
              }
            }}
          >
            <Field label="الكود"><input required value={ed.code} onChange={(e) => setEd({ ...ed, code: e.target.value })} /></Field>
            <div className="two compact-fields">
              <Field label="النوع"><select value={ed.type} onChange={(e) => setEd({ ...ed, type: e.target.value })}><option value="percent">نسبة %</option><option value="fixed">مبلغ ثابت</option></select></Field>
              <Field label="القيمة">
                <NumInput
                  min="0"
                  max={ed.type === 'percent' ? 100 : undefined}
                  required
                  value={ed.value}
                  onChange={(e) => setEd({ ...ed, value: Number(e.target.value) })}
                />
              </Field>
            </div>
            <Field label="الحد الأدنى للطلب"><NumInput min="0" value={ed.minOrder} onChange={(e) => setEd({ ...ed, minOrder: Number(e.target.value) })} /></Field>
            <div className="two compact-fields">
              <Field label="الحد الأقصى للاستخدام (اختياري)">
                <NumInput
                  min="1"
                  step="1"
                  placeholder="غير محدود"
                  value={ed.maxUses ?? ''}
                  onChange={(e) => setEd({ ...ed, maxUses: e.target.value === '' ? '' : Number(e.target.value) })}
                />
              </Field>
              <Field label="تاريخ انتهاء الصلاحية (اختياري)">
                <input
                  type="date"
                  dir="ltr"
                  value={ed.expiresAt || ''}
                  onChange={(e) => setEd({ ...ed, expiresAt: e.target.value })}
                />
              </Field>
            </div>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                style={{ width: 18, height: 18 }}
                checked={Boolean(ed.onePerCustomer)}
                onChange={(e) => setEd({ ...ed, onePerCustomer: e.target.checked })}
              />
              <span>مرة واحدة لكل عميل</span>
            </label>
            <div className="actions"><button className="btn btn-gold" type="submit" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ'}</button><button type="button" className="btn btn-ghost" disabled={saving} onClick={() => setEd(null)}>إلغاء</button></div>
          </form>
        </Modal>
      )}
    </>
  )
}
