import { useState } from 'react'
import { useStore, money } from '../store.jsx'
import { normalizeWhatsappNumber } from '../utils/paymentMethods.js'
import { I } from '../components/icons.jsx'
import { ResponsiveTable } from '../components/ResponsiveTable.jsx'
import { Head } from './AdminShared.jsx'

export function Customers() {
  const { db, api } = useStore()
  const [q, setQ] = useState('')

  const needle = q.trim().toLowerCase()
  const list = db.customers.filter((c) => (
    c.role === 'customer' &&
    (!needle || [c.name, c.phone, c.email].filter(Boolean).join(' ').toLowerCase().includes(needle))
  ))
  const spent = (cid) => db.orders.filter((o) => o.customerId === cid && o.status === 'مكتمل').reduce((s, o) => s + o.total, 0)

  return (
    <>
      <Head title="إدارة العملاء">
        <input type="search" aria-label="بحث عن عميل بالاسم أو الجوال أو البريد" style={{ width: 240 }} placeholder="بحث بالاسم أو الجوال أو البريد" value={q} onChange={(e) => setQ(e.target.value)} />
      </Head>
      <div className="panel tbl-wrap">
        <ResponsiveTable emptyText="">
          <thead>
            <tr>
              <th>الاسم</th>
              <th>الجوال</th>
              <th>البريد الإلكتروني</th>
              <th>الطلبات</th>
              <th>الإنفاق</th>
              <th>النقاط</th>
              <th>التواصل</th>
              <th>تعديل النقاط / حذف</th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.name}</strong></td>
                <td><span dir="ltr">{c.phone || '—'}</span></td>
                <td><span dir="ltr" style={{ fontSize: 12.5, color: 'var(--muted)' }}>{c.email || '—'}</span></td>
                <td>{db.orders.filter((o) => o.customerId === c.id).length}</td>
                <td>{money(spent(c.id))}</td>
                <td><b style={{ color: 'var(--gold-2)' }}>{c.points}</b></td>
                <td>
                  {c.phone && normalizeWhatsappNumber(c.phone) && (
                    <a
                      className="btn btn-wa btn-sm"
                      target="_blank"
                      rel="noreferrer"
                      href={`https://wa.me/${normalizeWhatsappNumber(c.phone)}`}
                      title="مراسلة العميل عبر واتساب"
                    >
                      {I.wa}
                    </a>
                  )}
                </td>
                <td className="actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => api.customers.save({ ...c, points: c.points + 50 })}>+50</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => api.customers.save({ ...c, points: Math.max(0, c.points - 50) })}>−50</button>
                  <button className="btn btn-danger btn-sm" onClick={() => confirm('حذف العميل نهائياً؟') && api.customers.remove(c.id)}>حذف</button>
                </td>
              </tr>
            ))}
          </tbody>
        </ResponsiveTable>
        {list.length === 0 && <div className="empty">لا يوجد عملاء</div>}
      </div>
    </>
  )
}
