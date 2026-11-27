import { useState } from 'react'
import { useStore } from '../store.jsx'
import { Modal, Field, Head, Switch } from './AdminShared.jsx'

export function Offers() {
  const { db, api } = useStore()
  const [ed, setEd] = useState(null)
  const blank = { title: '', desc: '', badge: 'عرض', active: true }
  const set = (k) => (e) => setEd({ ...ed, [k]: e.target.value })
  return (
    <>
      <Head title="العروض"><button className="btn btn-gold btn-sm" onClick={() => setEd(blank)}>+ عرض جديد</button></Head>
      {db.offers.length === 0 && <div className="panel empty">لا توجد عروض بعد. أضف عرضك الأول من الزر أعلاه.</div>}
      <div className="offers">{db.offers.map((o) => (
        <div className="offer" key={o.id} style={{ opacity: o.active ? 1 : 0.5 }}>
          <span className="b">{o.badge}</span>
          <h3>{o.title}</h3><p>{o.desc}</p>
          <div className="actions" style={{ marginTop: 16, position: 'relative', zIndex: 1 }}>
            <Switch on={o.active} onChange={(v) => api.offers.save({ ...o, active: v })} />
            <button className="btn btn-ghost btn-sm" onClick={() => setEd(o)}>تعديل</button>
            <button className="btn btn-danger btn-sm" onClick={() => api.offers.remove(o.id)}>حذف</button>
          </div>
        </div>))}</div>
      {ed && (
        <Modal title={ed.id ? 'تعديل عرض' : 'عرض جديد'} onClose={() => setEd(null)}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); api.offers.save(ed); setEd(null) }}>
            <Field label="العنوان"><input required value={ed.title} onChange={set('title')} /></Field>
            <Field label="الوصف"><textarea rows="2" value={ed.desc} onChange={set('desc')} /></Field>
            <Field label="الشارة"><input value={ed.badge} onChange={set('badge')} /></Field>
            <div className="actions"><button className="btn btn-gold" type="submit">حفظ</button><button type="button" className="btn btn-ghost" onClick={() => setEd(null)}>إلغاء</button></div>
          </form>
        </Modal>
      )}
    </>
  )
}
