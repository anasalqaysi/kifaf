import { useState } from 'react'
import { useStore, money, STATUSES } from '../store.jsx'
import { playOrderChime, unlockAudio } from '../utils/audio.js'
import { I } from '../components/icons.jsx'
import { ResponsiveTable } from '../components/ResponsiveTable.jsx'
import { formatPreorderTime } from '../utils/preorder.js'
import { DEFAULT_BRANCH_COORDS } from '../utils/deliveryZones.js'
import {
  getPaymentMethodLabel,
  isManualCoordinationPayment,
  buildAdminPaymentWhatsAppUrl,
} from '../utils/paymentMethods.js'
import { fmt, Modal, Field, Head } from './AdminShared.jsx'

function getOrderStatusWhatsAppUrl(order, targetStatus, storeName = 'كفاف') {
  if (!order || !order.phone) return '#'
  const cleanPhone = String(order.phone).replace(/\D/g, '').replace(/^0/, '966')
  const status = targetStatus || order.status || 'قيد التحضير'
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const orderUrl = origin ? `${origin}/order/${order.id}` : ''

  let statusMsg = ''

  switch (status) {
    case 'قيد التحضير':
      statusMsg = 'يقوم الباريستا بتحضير وتجهيز قهوتك الآن بكل عناية وإتقان.'
      break
    case 'جاهز للاستلام':
      statusMsg = `قهوتك اللذيذة جاهزة للاستلام الآن من ${storeName}! تفضل بالزيارة.`
      break
    case 'خرج للتوصيل':
      statusMsg = 'طلبك في الطريق إليك الآن مع كابتن التوصيل.'
      break
    case 'مكتمل':
      statusMsg = 'تم تسليم طلبك بنجاح، بالعافية والصحة عليك! نسعد دائماً بخدمتك.'
      break
    case 'ملغي':
      statusMsg = 'تم إلغاء الطلب. نعتذر منك، ويسعدنا تواصلك معنا دائماً.'
      break
    default:
      statusMsg = `حالة طلبك الآن: ${status}`
  }

  const lines = [
    `أهلاً بك عميلنا العزيز ${order.name || ''} في ${storeName}`,
    '',
    `*تحديث حالة الطلب #${order.no}*`,
    `الحالة الحالية: *${status}*`,
    statusMsg,
    '',
    order.items?.length
      ? `*الأصناف:* ${order.items.map((i) => `${i.name}${i.addons?.length ? ` (${i.addons.map((a) => a.name).join('، ')})` : ''} × ${i.qty}`).join('، ')}`
      : null,
    order.scheduledFor ? `*موعد التسليم (طلب مسبق):* ${formatPreorderTime(order.scheduledFor)}` : null,
    order.type === 'delivery' && order.address ?`*العنوان:* ${order.address}` : null,
    '',
    orderUrl ? `*رابط تتبع ومتابعة الطلب مباشرة:*` : null,
    orderUrl || null,
    '',
    `نسعد بخدمتك دائماً في ${storeName}`,
  ].filter(Boolean)

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`
}

export function Orders() {
  const { db, setOrderStatus, notify } = useStore()
  const storeName = db.settings?.name || 'كفاف'
  const branchCoords = db.deliverySettings?.branchCoords || DEFAULT_BRANCH_COORDS
  const [f, setF] = useState('الكل')
  const [linkModalOrder, setLinkModalOrder] = useState(null)
  const [customPaymentLink, setCustomPaymentLink] = useState('')
  const list = db.orders.filter((o) => f === 'الكل' || o.status === f)

  const openPaymentLinkModal = (order) => {
    setLinkModalOrder(order)
    setCustomPaymentLink(db.paymentSettings?.defaultPaymentLink || '')
  }

  const handleSendPaymentLink = (e) => {
    e.preventDefault()
    if (!linkModalOrder) return
    const url = buildAdminPaymentWhatsAppUrl({
      order: linkModalOrder,
      paymentSettings: db.paymentSettings,
      mode: 'link',
      customPaymentLink,
    })
    window.open(url, '_blank', 'noopener,noreferrer')
    setLinkModalOrder(null)
  }

  const changeStatusWithWhatsApp = async (event, order, status) => {
    event.preventDefault()
    // Open during the click so browsers don't block the window after awaiting.
    const tab = window.open('about:blank', '_blank')
    if (tab) tab.opener = null
    const saved = await setOrderStatus(order.id, status)
    if (!saved) {
      tab?.close()
      return
    }
    if (tab) tab.location.href = getOrderStatusWhatsAppUrl(order, status, storeName)
    else notify('تم حفظ الحالة. افتح رسالة واتساب من زر إشعار الحالة')
  }

  const handleTestChime = () => {
    unlockAudio()
    notify(playOrderChime(undefined, { preview: true }) ? 'تم تشغيل معاينة الجرس' : 'تعذر تشغيل الصوت على هذا الجهاز')
  }

  return (
    <>
      <Head title="الطلبات وإدارة المطبخ">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleTestChime}
            title="تجربة صوت جرس التنبيه"
          >
            تجربة رنين الجرس
          </button>
        </div>
      </Head>
      <div className="chips">
        {['الكل', ...STATUSES].map((s) => {
          const count = s === 'الكل' ? db.orders.length : db.orders.filter((o) => o.status === s).length
          return (
            <button key={s} className={`chip ${f === s ? 'on' : ''}`} onClick={() => setF(s)}>
              {s} {count > 0 && <span className="chip-count">({count})</span>}
            </button>
          )
        })}
      </div>
      {list.length === 0 ? <div className="panel empty">لا توجد طلبات في هذه الحالة</div> : (
        <div className="order-workspace">
          <ResponsiveTable className="orders-table">
            <thead>
              <tr>
                <th>#</th>
                <th>العميل</th>
                <th>الأصناف المطلوبة</th>
                <th>نوع الطلب</th>
                <th>الإجمالي والدفع</th>
                <th>الوقت</th>
                <th>الحالة</th>
                <th>تحديث الحالة</th>
                <th>إشعار واتساب للعميل</th>
              </tr>
            </thead>
            <tbody>
              {list.map((o) => {
                const isNew = o.status === 'جديد'
                return (
                  <tr key={o.id} className={isNew ? 'tr-new-order' : ''}>
                    <td>
                      <b style={{ color: isNew ? 'var(--gold-2)' : 'inherit' }}>#{o.no}</b>
                      {isNew && <span className="pulse-dot" title="طلب جديد بانتظار التحضير" />}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{o.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }} dir="ltr">{o.phone}</div>
                    </td>
                    <td className="order-card-items" style={{ fontSize: 14 }}>
                      <div style={{ fontWeight: 500 }}>
                        {o.items.map((i) => `${i.name}${i.addons?.length ? ` (${i.addons.map((a) => a.name).join('، ')})` : ''} × ${i.qty}`).join('، ')}
                      </div>
                      {o.scheduledFor && (
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            marginTop: 5,
                            padding: '3px 8px',
                            borderRadius: 999,
                            background: 'rgba(180, 114, 15, 0.14)',
                            color: '#8a5508',
                            border: '1px solid rgba(180, 114, 15, 0.3)',
                            fontSize: 11.5,
                            fontWeight: 700,
                          }}
                        >
                          طلب مسبق · {formatPreorderTime(o.scheduledFor)}
                        </div>
                      )}
                      {o.note && <div style={{ color: 'var(--amber)', fontSize: 12, marginTop: 3 }}>ملاحظة: {o.note}</div>}
                    </td>
                    <td>
                      <span className="order-type-tag">
                        {{ pickup: 'استلام من الفرع', delivery: 'توصيل' }[o.type] || 'استلام من الفرع'}
                      </span>
                      {o.type === 'delivery' && (
                        <div style={{ fontSize: 12, marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {o.deliveryZone?.name && (
                            <span style={{ color: '#1f8a4c', fontWeight: 600, fontSize: 12 }}>
                              {o.deliveryZone.name}
                            </span>
                          )}
                          {o.address && (
                            <div style={{ color: 'var(--muted)', fontSize: 12, maxWidth: 220, lineHeight: 1.3 }} title={o.address}>
                              {o.address}
                            </div>
                          )}
                          <a
                            href={
                              o.mapLink ||
                              (o.deliveryLocation?.lat
                                ? `https://maps.google.com/?q=${o.deliveryLocation.lat},${o.deliveryLocation.lng}`
                                : o.address
                                ? `https://maps.google.com/?q=${encodeURIComponent(o.address)}`
                                : `https://maps.google.com/?q=${branchCoords.lat},${branchCoords.lng}`)
                            }
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              background: '#1a73e8',
                              color: '#ffffff',
                              padding: '6px 12px',
                              borderRadius: 8,
                              fontWeight: 600,
                              fontSize: 12,
                              textDecoration: 'none',
                              marginTop: 4,
                              width: 'fit-content',
                              boxShadow: '0 2px 6px rgba(26,115,232,0.35)',
                              transition: 'all 0.15s ease',
                            }}
                            title="فتح موقع العميل مباشرة في خرائط قوقل بنقرة واحدة"
                          >
                            فتح في Google Maps
                          </a>
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{money(o.total)}</div>
                      <div
                        style={{
                          fontSize: 12,
                          marginTop: 2,
                          color: isManualCoordinationPayment(o.paymentMethod) ? 'var(--gold-2)' : 'var(--muted)',
                          fontWeight: isManualCoordinationPayment(o.paymentMethod) ? 600 : 400,
                        }}
                      >
                        {getPaymentMethodLabel(o.paymentMethod, o.type)}
                      </div>
                      {o.coupon && <div style={{ fontSize: 12, color: 'var(--gold-2)' }}>كوبون: {o.coupon}</div>}
                    </td>
                    <td className="order-card-time" style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{fmt(o.createdAt)}</td>
                    <td>
                      <select
                        style={{ width: 135, padding: '6px 8px', fontSize: 12, borderRadius: 8, background: 'var(--bg-3)', color: 'var(--cream)', border: '1px solid var(--line)' }}
                        value={o.status}
                        onChange={async (e) => {
                          const val = e.target.value
                          if (await setOrderStatus(o.id, val)) notify(`تم تغيير حالة طلب #${o.no} إلى"${val}"`)
                        }}
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        {isNew && (
                          <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                            <button
                              type="button"
                              className="btn btn-gold btn-sm quick-action-btn"
                              onClick={async () => {
                                if (await setOrderStatus(o.id, 'قيد التحضير')) notify(`طلب #${o.no} أصبح قيد التحضير`)
                              }}
                            >
                              بدء التحضير
                            </button>
                            <a
                              className="btn btn-wa btn-sm"
                              target="_blank"
                              rel="noreferrer"
                              href={getOrderStatusWhatsAppUrl(o, 'قيد التحضير', storeName)}
                              onClick={(e) => changeStatusWithWhatsApp(e, o, 'قيد التحضير')}
                              title="بدء التحضير وإرسال إشعار فوري عبر واتساب"
                              style={{ padding: '6px 8px' }}
                            >
                              {I.wa}
                            </a>
                          </div>
                        )}
                        {o.status === 'قيد التحضير' && (
                          <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-sm quick-action-btn btn-ready"
                              onClick={async () => {
                                const next = o.type === 'delivery' ? 'خرج للتوصيل' : 'جاهز للاستلام'
                                if (await setOrderStatus(o.id, next)) notify(`طلب #${o.no} أصبح ${next}`)
                              }}
                            >
                              {o.type === 'delivery' ?'خرج للتوصيل' : 'جاهز للاستلام'}
                            </button>
                            <a
                              className="btn btn-wa btn-sm"
                              target="_blank"
                              rel="noreferrer"
                              href={getOrderStatusWhatsAppUrl(o, o.type === 'delivery' ? 'خرج للتوصيل' : 'جاهز للاستلام', storeName)}
                              onClick={(e) => {
                                const next = o.type === 'delivery' ? 'خرج للتوصيل' : 'جاهز للاستلام'
                                changeStatusWithWhatsApp(e, o, next)
                              }}
                              title={`تحديث إلى ${o.type === 'delivery' ? 'خرج للتوصيل' : 'جاهز للاستلام'} وإرسال واتساب`}
                              style={{ padding: '6px 8px' }}
                            >
                              {I.wa}
                            </a>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 12, padding: '3px 8px' }}
                              onClick={async () => {
                                if (await setOrderStatus(o.id, 'جديد')) notify(`إعادة طلب #${o.no} إلى جديد ↩`)
                              }}
                              title="إعادة إلى جديد"
                            >
                              ↩ جديد
                            </button>
                          </div>
                        )}
                        {['جاهز للاستلام', 'خرج للتوصيل'].includes(o.status) && (
                          <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-gold btn-sm quick-action-btn"
                              onClick={async () => {
                                if (await setOrderStatus(o.id, 'مكتمل')) notify(`تم إكمال وتسليم طلب #${o.no} بنجاح`)
                              }}
                            >
                              تسليم الطلب
                            </button>
                            <a
                              className="btn btn-wa btn-sm"
                              target="_blank"
                              rel="noreferrer"
                              href={getOrderStatusWhatsAppUrl(o, 'مكتمل', storeName)}
                              onClick={(e) => changeStatusWithWhatsApp(e, o, 'مكتمل')}
                              title="تسليم الطلب وإرسال رسالة شكر عبر واتساب"
                              style={{ padding: '6px 8px' }}
                            >
                              {I.wa}
                            </a>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 12, padding: '3px 8px' }}
                              onClick={async () => {
                                if (await setOrderStatus(o.id, 'قيد التحضير')) notify(`إعادة طلب #${o.no} للتحضير`)
                              }}
                              title="إعادة للتحضير"
                            >
                              ↩ تحضير
                            </button>
                          </div>
                        )}
                        {o.status === 'مكتمل' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 12, color: 'var(--green)', fontWeight: 600 }}>مكتمل</span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 12, padding: '3px 8px' }}
                              onClick={async () => {
                                if (await setOrderStatus(o.id, 'جاهز للاستلام')) notify(`إعادة طلب #${o.no} إلى جاهز للاستلام`)
                              }}
                              title="تعديل الحالة"
                            >
                              ↩ تراجع
                            </button>
                          </div>
                        )}
                        {o.status === 'ملغي' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 12, color: 'var(--muted)' }}>ملغي</span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 12, padding: '3px 8px' }}
                              onClick={async () => {
                                if (await setOrderStatus(o.id, 'جديد')) notify(`إعادة تنشيط طلب #${o.no}`)
                              }}
                              title="إعادة تفعيل"
                            >
                              تنشيط
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
                        {isManualCoordinationPayment(o.paymentMethod) && o.status !== 'ملغي' && o.status !== 'مكتمل' && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                            <a
                              className="btn btn-gold btn-sm"
                              target="_blank"
                              rel="noreferrer"
                              href={buildAdminPaymentWhatsAppUrl({
                                order: o,
                                paymentSettings: db.paymentSettings,
                                mode: 'bank',
                              })}
                              title="إرسال بيانات الحساب البنكي والآيبان للعميل عبر واتساب"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', fontSize: 11.5, fontWeight: 700 }}
                            >
                              {I.wa}
                              <span>إرسال الحساب البنكي</span>
                            </a>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => openPaymentLinkModal(o)}
                              title="إرسال رابط دفع مباشر للعميل عبر واتساب"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', fontSize: 11.5, fontWeight: 600 }}
                            >
                              {I.card}
                              <span>إرسال رابط دفع</span>
                            </button>
                          </div>
                        )}
                        <a
                          className="btn btn-wa btn-sm"
                          target="_blank"
                          rel="noreferrer"
                          href={getOrderStatusWhatsAppUrl(o, o.status, storeName)}
                          title={`إرسال إشعار حالة الطلب (${o.status}) للعميل عبر واتساب`}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, padding: '6px 12px', fontSize: 12 }}
                        >
                          {I.wa}
                          <span>إشعار ({o.status})</span>
                        </a>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </ResponsiveTable>
        </div>
      )}

      {linkModalOrder && (
        <Modal
          title={`إرسال رابط دفع للطلب #${linkModalOrder.no} (${linkModalOrder.name})`}
          onClose={() => setLinkModalOrder(null)}
        >
          <form className="form" onSubmit={handleSendPaymentLink}>
            <p style={{ fontSize: 13, color: 'var(--muted)', margin: 0, lineHeight: 1.6 }}>
              الإجمالي المطلوب سداده لهذا الطلب هو <strong style={{ color: 'var(--gold-2)' }}>{money(linkModalOrder.total)}</strong>. الصق رابط الدفع أدناه ليتم إرساله للعميل عبر واتساب مع تفاصيل الطلب.
            </p>
            <Field label="رابط الدفع المباشر (URL)">
              <input
                type="url"
                dir="ltr"
                placeholder="https://pay..."
                value={customPaymentLink}
                onChange={(e) => setCustomPaymentLink(e.target.value)}
                autoFocus
              />
            </Field>
            <div className="actions" style={{ marginTop: 12 }}>
              <button type="submit" className="btn btn-wa" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {I.wa}
                <span>فتح واتساب وإرسال الرابط</span>
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setLinkModalOrder(null)}>
                إلغاء
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
