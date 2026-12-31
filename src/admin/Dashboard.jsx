import { useMemo } from 'react'
import { useStore, money } from '../store.jsx'
import { resolveProductRecipe } from '../utils/productHelpers.js'
import { ResponsiveTable } from '../components/ResponsiveTable.jsx'
import { pill, Head } from './AdminShared.jsx'

function getDailyStats(done) {
  const today = new Date().toDateString()
  const todays = done.filter((o) => new Date(o.createdAt).toDateString() === today)
  const days = [...Array(7)].map((_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (6 - i))
    const sum = done.filter((o) => new Date(o.createdAt).toDateString() === d.toDateString()).reduce((s, o) => s + o.total, 0)
    return { l: d.toLocaleDateString('ar-SA-u-nu-latn', { weekday: 'short' }), v: sum }
  })
  const max = Math.max(...days.map((d) => d.v), 1)
  return { todays, days, max }
}

/* ---------------- Dashboard ---------------- */
export function Dashboard() {
  const { db } = useStore()
  const done = useMemo(() => db.orders.filter((o) => o.status !== 'ملغي'), [db.orders])
  const { todays, days, max } = useMemo(() => getDailyStats(done), [done])

  // تنبيهات المخزون تشمل المواد الخام، المواد نصف المصنّعة، والمنتجات الجاهزة (بدون وصفة)
  const lowIngs = (db.ingredients || []).filter((i) => (Number(i.stock) || 0) <= (Number(i.minStock) || 0))
  const lowPreps = (db.preparations || []).filter((p) => (Number(p.stock) || 0) <= (Number(p.minStock) || 0))
  const lowProds = db.products.filter((p) => resolveProductRecipe(p, db.recipes || []).length === 0 && p.stock <= p.minStock)
  const totalLow = lowIngs.length + lowPreps.length + lowProds.length

  const sold = {}
  done.forEach((o) => o.items.forEach((i) => { sold[i.name] = (sold[i.name] || 0) + i.qty }))
  const top = Object.entries(sold).sort((a, b) => b[1] - a[1]).slice(0, 5)

  return (
    <>
      <Head title="لوحة المعلومات" />
      <div className="stats">
        <div className="stat"><span>مبيعات اليوم</span><b>{money(todays.reduce((s, o) => s + o.total, 0))}</b></div>
        <div className="stat"><span>طلبات اليوم</span><b>{todays.length}</b></div>
        <div className="stat"><span>العملاء</span><b>{db.customers.filter((c) => c.role === 'customer').length}</b></div>
        <div className={`stat ${totalLow > 0 ? 'warn' : ''}`}><span>تنبيهات المخزون</span><b>{totalLow}</b></div>
      </div>
      <div className="cols">
        <div className="panel"><h3>مبيعات آخر 7 أيام</h3>
          <div className="chart">{days.map((d) => <div className="col" key={d.l}><span>{d.v ? Math.round(d.v) : ''}</span><i style={{ height: `${(d.v / max) * 100}%` }} /><span>{d.l}</span></div>)}</div>
        </div>
        <div className="panel">
          <h3>مواد خام ومخزون منخفض ({totalLow})</h3>
          {totalLow === 0 ?<div className="empty">كل المواد الخام والمنتجات متوفرة</div> : (
            <div style={{ display: 'grid', gap: 10 }}>
              {lowIngs.map((ing) => (
                <div className="stock-row" key={ing.id}>
                  <div>
                    <span style={{ fontWeight: 600 }}>{ing.name} (مادة خام)</span>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>حد التنبيه: {ing.minStock} {ing.unit}</div>
                    <div className="bar low"><i style={{ width: `${Math.min(100, (ing.stock / (ing.minStock || 1)) * 100)}%` }} /></div>
                  </div>
                  <b style={{ color: 'var(--amber)', textAlign: 'left' }}>{ing.stock} {ing.unit}</b>
                </div>
              ))}
              {lowPreps.map((prep) => (
                <div className="stock-row" key={prep.id}>
                  <div>
                    <span style={{ fontWeight: 600 }}>{prep.name} (نصف مصنّع)</span>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>حد التنبيه: {prep.minStock} {prep.yieldUnit}</div>
                    <div className="bar low"><i style={{ width: `${Math.min(100, (prep.stock / (prep.minStock || 1)) * 100)}%` }} /></div>
                  </div>
                  <b style={{ color: 'var(--amber)', textAlign: 'left' }}>{prep.stock} {prep.yieldUnit}</b>
                </div>
              ))}
              {lowProds.map((p) => (
                <div className="stock-row" key={p.id}>
                  <div>
                    <span>{p.name} (منتج جاهز)</span>
                    <div className="bar low"><i style={{ width: `${Math.min(100, (p.stock / (p.minStock || 1)) * 100)}%` }} /></div>
                  </div>
                  <b style={{ color: 'var(--amber)', textAlign: 'left' }}>{p.stock} قطعة</b>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="cols">
        <div className="panel"><h3>آخر الطلبات</h3>
          {db.orders.length === 0 ? <div className="empty">لا توجد طلبات بعد. جرّب إنشاء طلب من واجهة الزبون.</div> : (
            <div className="tbl-wrap"><ResponsiveTable><thead><tr><th>#</th><th>العميل</th><th>المبلغ</th><th>الحالة</th></tr></thead>
              <tbody>{db.orders.slice(0, 6).map((o) => <tr key={o.id}><td>{o.no}</td><td>{o.name}</td><td>{money(o.total)}</td><td>{pill(o.status)}</td></tr>)}</tbody></ResponsiveTable></div>
          )}
        </div>
        <div className="panel"><h3>الأكثر مبيعاً</h3>
          {top.length === 0 ? <div className="empty">—</div> : top.map(([n, q]) => <div className="stock-row" key={n}><span>{n}</span><b style={{ color: 'var(--gold-2)' }}>{q}</b></div>)}
        </div>
      </div>
    </>
  )
}
