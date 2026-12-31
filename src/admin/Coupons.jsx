import { useState } from 'react'
import { useStore, money } from '../store.jsx'
import { ResponsiveTable } from '../components/ResponsiveTable.jsx'
import { NumInput } from '../components/NumInput.jsx'
import { Modal, Field, Head, Switch } from './AdminShared.jsx'

export function Coupons() {
  const { db, api } = useStore()
  const [ed, setEd] = useState(null)
  const blank = { code: '', type: 'percent', value: 10, minOrder: 0, maxUses: '', onePerCustomer: false, active: true, uses: 0 }
  return (
    <>
      <Head title="الكوبونات"><button className="btn btn-gold btn-sm" onClick={() => setEd(blank)}>+ كوبون جديد</button></Head>
      <div className="panel tbl-wrap"><ResponsiveTable>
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
      </ResponsiveTable></div>
      {ed && (
        <Modal title={ed.id ? 'تعديل كوبون' : 'كوبون جديد'} onClose={() => setEd(null)}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); api.coupons.save({ ...ed, code: ed.code.toUpperCase() }); setEd(null) }}>
            <Field label="الكود"><input required value={ed.code} onChange={(e) => setEd({ ...ed, code: e.target.value })} /></Field>
            <div className="two compact-fields">
              <Field label="النوع"><select value={ed.type} onChange={(e) => setEd({ ...ed, type: e.target.value })}><option value="percent">نسبة %</option><option value="fixed">مبلغ ثابت</option></select></Field>
              <Field label="القيمة"><NumInput min="0" required value={ed.value} onChange={(e) => setEd({ ...ed, value: Number(e.target.value) })} /></Field>
            </div>
            <Field label="الحد الأدنى للطلب"><NumInput min="0" value={ed.minOrder} onChange={(e) => setEd({ ...ed, minOrder: Number(e.target.value) })} /></Field>
            <Field label="الحد الأقصى للاستخدام (اختياري)">
              <NumInput
                min="1"
                step="1"
                placeholder="غير محدود"
                value={ed.maxUses ?? ''}
                onChange={(e) => setEd({ ...ed, maxUses: e.target.value === '' ? '' : Number(e.target.value) })}
              />
            </Field>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                style={{ width: 18, height: 18 }}
                checked={Boolean(ed.onePerCustomer)}
                onChange={(e) => setEd({ ...ed, onePerCustomer: e.target.checked })}
              />
              <span>مرة واحدة لكل عميل</span>
            </label>
            <div className="actions"><button className="btn btn-gold" type="submit">حفظ</button><button type="button" className="btn btn-ghost" onClick={() => setEd(null)}>إلغاء</button></div>
          </form>
        </Modal>
      )}
    </>
  )
}
