import { useEffect, useRef } from 'react'
import { supabase, isSupabaseConfigured } from '../supabase.js'
import { playOrderChime } from '../utils/audio.js'
import {
  sendCustomerNotification,
  getOrderStatusNotification,
} from '../utils/notifications.js'
import {
  mapDbOrder,
  mapDbCustomer,
  mapDbProduct,
  mapDbIngredient,
  mapDbCoupon,
  mapDbSettings,
} from './mappers.js'

export function useSupabaseSync({ setDb, user, notify }) {
  const userRef = useRef(user)
  useEffect(() => {
    userRef.current = user
  }, [user])

  const lastOrderCountRef = useRef(0)
  const pendingStatusUpdatesRef = useRef({})
  const liveChannelRef = useRef(null)

  useEffect(() => {
    if (!isSupabaseConfigured) return

    let isMounted = true

    // 1. جلب البيانات الأولية من Supabase
    const fetchFromSupabase = async () => {
      try {
        const [ordersRes, prodsRes, ingsRes, custsRes, couponsRes, settingsRes] = await Promise.all([
          supabase.from('orders').select('*').order('created_at', { ascending: false }),
          supabase.from('products').select('*'),
          supabase.from('ingredients').select('*'),
          supabase.from('customers').select('*'),
          supabase.from('coupons').select('*'),
          supabase.from('settings').select('*'),
        ])

        if (!isMounted) return

        setDb((prev) => {
          const next = { ...prev }

          if (ordersRes.data && !ordersRes.error) {
            next.orders = ordersRes.data.map(mapDbOrder)
            lastOrderCountRef.current = next.orders.length
          }
          if (prodsRes.data && prodsRes.data.length > 0 && !prodsRes.error) {
            next.products = prodsRes.data.map(mapDbProduct)
          }
          if (ingsRes.data && ingsRes.data.length > 0 && !ingsRes.error) {
            next.ingredients = ingsRes.data.map(mapDbIngredient)
          }
          if (custsRes.data && !custsRes.error) {
            next.customers = custsRes.data.map(mapDbCustomer)
          }
          if (couponsRes.data && couponsRes.data.length > 0 && !couponsRes.error) {
            next.coupons = couponsRes.data.map(mapDbCoupon)
          }
          if (settingsRes.data && settingsRes.data.length > 0 && !settingsRes.error) {
            const defaultRow = settingsRes.data.find((r) => r.id === 'default')
            if (defaultRow) {
              next.settings = { ...prev.settings, ...mapDbSettings(defaultRow) }
            }

            const deliveryRow = settingsRes.data.find((r) => r.id === 'delivery_config')
            if (deliveryRow && deliveryRow.tagline) {
              try {
                const config = JSON.parse(deliveryRow.tagline)
                if (config.zones && Array.isArray(config.zones)) {
                  next.deliveryZones = config.zones
                }
                if (config.deliverySettings) {
                  next.deliverySettings = { ...prev.deliverySettings, ...config.deliverySettings }
                }
              } catch (e) {
                console.error('Error parsing delivery config from Supabase:', e)
              }
            }

            const notifRow = settingsRes.data.find((r) => r.id === 'customer_notifications')
            if (notifRow && notifRow.tagline) {
              try {
                const configNotifs = JSON.parse(notifRow.tagline)
                if (Array.isArray(configNotifs)) {
                  next.notifications = configNotifs
                }
              } catch (e) {
                console.error('Error parsing customer notifications from Supabase:', e)
              }
            }

            const paymentRow = settingsRes.data.find((r) => r.id === 'payment_config')
            if (paymentRow && paymentRow.tagline) {
              try {
                const parsedPayment = JSON.parse(paymentRow.tagline)
                if (parsedPayment && typeof parsedPayment === 'object') {
                  next.paymentSettings = { ...prev.paymentSettings, ...parsedPayment }
                }
              } catch (e) {
                console.error('Error parsing payment config from Supabase:', e)
              }
            }
          }

          return next
        })
      } catch (err) {
        console.error('Supabase initial fetch failed:', err)
      }
    }

    fetchFromSupabase()

    // 2. اشتراك البث اللحظي عبر قنوات Supabase Realtime
    const channel = supabase.channel('kifaf-live-stream')
    liveChannelRef.current = channel

    channel
      .on('broadcast', { event: 'customer_notification' }, ({ payload }) => {
        if (!isMounted || !payload) return
        const notif = payload
        setDb((prev) => {
          const list = prev.notifications || []
          if (list.some((n) => n.id === notif.id)) return prev
          return { ...prev, notifications: [notif, ...list].slice(0, 100) }
        })

        const currentUser = userRef.current
        const isForAll = notif.targetType === 'all'
        let isForMe = isForAll
        if (!isForMe && currentUser) {
          if (notif.customerId && String(notif.customerId) === String(currentUser.id)) isForMe = true
          if (notif.customerPhone && currentUser.phone) {
            const cleanA = String(notif.customerPhone).replace(/\D/g, '')
            const cleanB = String(currentUser.phone).replace(/\D/g, '')
            if (cleanA.endsWith(cleanB) || cleanB.endsWith(cleanA)) isForMe = true
          }
        }

        if (isForMe) {
          sendCustomerNotification({
            title: notif.title,
            body: notif.body,
            url: notif.url,
          })
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (payload) => {
        if (!isMounted) return
        if (payload.eventType === 'INSERT') {
          const newOrder = mapDbOrder(payload.new)
          setDb((prev) => {
            if (prev.orders.some((x) => x.id === newOrder.id)) return prev
            if (userRef.current?.role === 'admin') { try { playOrderChime() } catch {} }
            notify(`طلب جديد #${newOrder.no} من ${newOrder.name}`)
            lastOrderCountRef.current = prev.orders.length + 1
            return { ...prev, orders: [newOrder, ...prev.orders] }
          })
        } else if (payload.eventType === 'UPDATE') {
          const updated = mapDbOrder(payload.new)
          const pending = pendingStatusUpdatesRef.current[updated.id]
          if (pending && (pending.saving || Date.now() - pending.timestamp < 4000)) {
            updated.status = pending.status
          }
          setDb((prev) => {
            const prevOrder = prev.orders.find((x) => x.id === updated.id)
            if (prevOrder && prevOrder.status !== updated.status) {
              const currentUser = userRef.current
              const isMine =
                currentUser &&
                (updated.customerId === currentUser.id ||
                  (currentUser.phone && updated.phone === currentUser.phone))
              if (isMine) {
                const notif = getOrderStatusNotification(updated, updated.status)
                if (notif) {
                  sendCustomerNotification({
                    title: notif.title,
                    body: notif.body,
                    url: notif.url,
                  })
                }
              }
            }
            return {
              ...prev,
              orders: prev.orders.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)),
            }
          })
        } else if (payload.eventType === 'DELETE') {
          setDb((prev) => ({
            ...prev,
            orders: prev.orders.filter((x) => x.id !== String(payload.old.id)),
          }))
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, (payload) => {
        if (!isMounted) return
        if (payload.new?.id === 'delivery_config' && payload.new?.tagline) {
          try {
            const config = JSON.parse(payload.new.tagline)
            setDb((prev) => ({
              ...prev,
              deliveryZones: Array.isArray(config.zones) ? config.zones : prev.deliveryZones,
              deliverySettings: config.deliverySettings ? { ...prev.deliverySettings, ...config.deliverySettings } : prev.deliverySettings,
            }))
          } catch (e) {
            console.error('Error handling realtime delivery config:', e)
          }
        }
        if (payload.new?.id === 'customer_notifications' && payload.new?.tagline) {
          try {
            const parsedNotifs = JSON.parse(payload.new.tagline)
            if (Array.isArray(parsedNotifs)) {
              setDb((prev) => ({ ...prev, notifications: parsedNotifs }))
            }
          } catch (e) {
            console.error('Error handling realtime customer notifications:', e)
          }
        }
        if (payload.new?.id === 'payment_config' && payload.new?.tagline) {
          try {
            const parsedPayment = JSON.parse(payload.new.tagline)
            if (parsedPayment && typeof parsedPayment === 'object') {
              setDb((prev) => ({
                ...prev,
                paymentSettings: { ...prev.paymentSettings, ...parsedPayment },
              }))
            }
          } catch (e) {
            console.error('Error handling realtime payment config:', e)
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, (payload) => {
        if (!isMounted) return
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const c = mapDbCustomer(payload.new)
          setDb((prev) => ({
            ...prev,
            customers: prev.customers.some((x) => x.id === c.id)
              ? prev.customers.map((x) => (x.id === c.id ? c : x))
              : [...prev.customers, c],
          }))
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ingredients' }, (payload) => {
        if (!isMounted) return
        if (payload.eventType === 'DELETE') {
          setDb((prev) => ({ ...prev, ingredients: prev.ingredients.filter((x) => x.id !== String(payload.old.id)) }))
        } else if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const ing = mapDbIngredient(payload.new)
          setDb((prev) => ({
            ...prev,
            ingredients: prev.ingredients.some((x) => x.id === ing.id)
              ? prev.ingredients.map((x) => (x.id === ing.id ? ing : x))
              : [...prev.ingredients, ing],
          }))
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, (payload) => {
        if (!isMounted) return
        setDb((prev) => {
          if (payload.eventType === 'DELETE') {
            return { ...prev, products: prev.products.filter((p) => p.id !== String(payload.old.id)) }
          }
          const product = mapDbProduct(payload.new)
          // Visibility is currently local; don't reset it on a stock event.
          const existing = prev.products.find((p) => p.id === product.id)
          if (existing) product.active = existing.active
          return {
            ...prev,
            products: existing ? prev.products.map((p) => p.id === product.id ? product : p) : [...prev.products, product],
          }
        })
      })
      .subscribe()

    // 3. فحص دوري خفيف وسريع كل 2.5 ثانية (Poller) لضمان التزامن حتى لو قطعت شبكة الجوال أو شاشة القفل
    const pollInterval = setInterval(() => {
      supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false })
        .then(({ data, error }) => {
          if (!isMounted || error || !data) return
          const now = Date.now()
          const serverOrders = data.map(mapDbOrder).map((so) => {
            const pending = pendingStatusUpdatesRef.current[so.id]
            if (pending && (pending.saving || now - pending.timestamp < 4000)) {
              return { ...so, status: pending.status }
            }
            return so
          })

          setDb((prev) => {
            const hasDelta =
              serverOrders.length !== prev.orders.length ||
              serverOrders.some((so, idx) => {
                const lo = prev.orders[idx]
                return !lo || lo.id !== so.id || lo.status !== so.status
              })

            if (hasDelta) {
              if (serverOrders.length > (lastOrderCountRef.current || prev.orders.length)) {
                if (userRef.current?.role === 'admin') { try { playOrderChime() } catch {} }
                notify(`وصل طلب جديد!`)
              }
              lastOrderCountRef.current = serverOrders.length
              return { ...prev, orders: serverOrders }
            }
            return prev
          })
        })
        .catch(() => {})
    }, 2500)

    return () => {
      isMounted = false
      clearInterval(pollInterval)
      supabase.removeChannel(channel)
      liveChannelRef.current = null
    }
  }, [notify, setDb])

  return { pendingStatusUpdatesRef, liveChannelRef }
}
