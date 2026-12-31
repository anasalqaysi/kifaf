import { useEffect, useRef, useState } from 'react'
import { supabase, isSupabaseConfigured } from '../supabase.js'
import { playOrderChime } from '../utils/audio.js'
import {
  sendCustomerNotification,
} from '../utils/notifications.js'
import {
  mapDbOrder,
  mapDbCustomer,
  mapDbProduct,
  mapDbIngredient,
  mapDbPreparation,
  mapDbRecipe,
  mapDbCoupon,
  mapDbSettings,
} from './mappers.js'
import { CUSTOMER_SAFE_COLUMNS, logError } from './helpers.js'

const mapDbNotification = (row) => ({
  id: String(row.id),
  targetType: row.target_type || 'all',
  customerId: row.customer_id || null,
  customerPhone: row.customer_phone || null,
  customerName: row.customer_name || null,
  title: row.title || '',
  body: row.body || '',
  url: row.url || '/',
  createdAt: row.created_at || new Date().toISOString(),
})

const mapAvailabilityRows = (rows) => {
  const map = {}
  if (!Array.isArray(rows)) return map
  rows.forEach((row) => {
    if (!row?.product_id) return
    map[String(row.product_id)] = {
      available: Boolean(row.is_available),
      maxServings: Math.max(0, Number(row.max_servings) || 0),
    }
  })
  return map
}

export function useSupabaseSync({ setDb, user, authUserId, notify }) {
  const userRef = useRef(user)
  useEffect(() => {
    userRef.current = user
  }, [user])

  const isAdmin = user?.role === 'admin'
  const lastOrderCountRef = useRef(0)
  const pendingStatusUpdatesRef = useRef({})
  const liveChannelRef = useRef(null)
  const seenNotifIdsRef = useRef(new Set())
  const lastPublicRefreshRef = useRef(0)
  const catalogDebounceRef = useRef(null)
  const [loadedAuthUserId, setLoadedAuthUserId] = useState(null)
  const ordersLoaded = !isSupabaseConfigured || !authUserId || loadedAuthUserId === authUserId

  // 1. مزامنة البيانات العامة للمتجر (المنيو التسويقي الآمن، توفر المنتجات العام، الإعدادات العامة، الإشعارات العامة)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return

    let isMounted = true

    const refreshPublicMenuAndAvailability = async ({ force = false } = {}) => {
      const now = Date.now()
      if (!force && now - lastPublicRefreshRef.current < 15000) return
      lastPublicRefreshRef.current = now
      try {
        const [prodsRes, availRes] = await Promise.all([
          supabase.rpc('get_public_menu_products'),
          supabase.rpc('get_public_product_availability'),
        ])
        if (!isMounted) return
        setDb((prev) => {
          const next = { ...prev }
          if (prodsRes.data && !prodsRes.error && userRef.current?.role !== 'admin') {
            next.products = prodsRes.data.map(mapDbProduct)
          }
          if (availRes.data && !availRes.error) {
            next.productAvailability = mapAvailabilityRows(availRes.data)
          }
          return next
        })
      } catch {}
    }

    const fetchPublicCatalog = async () => {
      lastPublicRefreshRef.current = Date.now()
      try {
        const [prodsRes, availRes, settingsRes, notifsRes] = await Promise.all([
          supabase.rpc('get_public_menu_products'),
          supabase.rpc('get_public_product_availability'),
          supabase.from('settings').select('*').in('id', ['default', 'delivery_config', 'categories_config']),
          supabase.from('customer_notifications').select('*').order('created_at', { ascending: false }).limit(100),
        ])

        if (!isMounted) return

        setDb((prev) => {
          const next = { ...prev }

          if (prodsRes.data && !prodsRes.error && userRef.current?.role !== 'admin') {
            next.products = prodsRes.data.map(mapDbProduct)
          }
          if (availRes.data && !availRes.error) {
            next.productAvailability = mapAvailabilityRows(availRes.data)
          }
          if (notifsRes.data && !notifsRes.error) {
            const mapped = notifsRes.data.map(mapDbNotification)
            mapped.forEach((n) => seenNotifIdsRef.current.add(n.id))
            next.notifications = mapped
          }
          if (settingsRes.data && settingsRes.data.length > 0 && !settingsRes.error) {
            const defaultRow = settingsRes.data.find((r) => r.id === 'default')
            if (defaultRow) {
              const mappedSettings = mapDbSettings(defaultRow)
              next.settings = { ...prev.settings, ...mappedSettings }
              next.paymentSettings = {
                ...prev.paymentSettings,
                checkoutMode: mappedSettings.checkoutMode || prev.paymentSettings?.checkoutMode || 'direct',
              }
            }

            const categoriesRow = settingsRes.data.find((r) => r.id === 'categories_config')
            if (categoriesRow && categoriesRow.tagline) {
              try {
                const config = JSON.parse(categoriesRow.tagline)
                if (Array.isArray(config.categories) && config.categories.length > 0) {
                  next.categories = config.categories
                }
              } catch (e) {
                logError('Error parsing categories config from Supabase:', e)
              }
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
                logError('Error parsing delivery config from Supabase:', e)
              }
            }
          }

          return next
        })
      } catch (err) {
        logError('Supabase public catalog fetch failed:', err)
      }
    }

    fetchPublicCatalog()

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshPublicMenuAndAvailability()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    const channel = supabase.channel('kifaf-live-stream')
    liveChannelRef.current = channel

    channel
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'customer_notifications', filter: 'target_type=eq.all' },
        (payload) => {
          if (!isMounted || !payload.new) return
          const notif = mapDbNotification(payload.new)
          setDb((prev) => {
            const list = prev.notifications || []
            if (list.some((n) => n.id === notif.id)) return prev
            return { ...prev, notifications: [notif, ...list].slice(0, 100) }
          })
          if (!seenNotifIdsRef.current.has(notif.id)) {
            seenNotifIdsRef.current.add(notif.id)
            sendCustomerNotification({
              title: notif.title,
              body: notif.body,
              url: notif.url,
            })
          }
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, (payload) => {
        if (!isMounted) return
        if (payload.new?.id === 'default') {
          const mappedSettings = mapDbSettings(payload.new)
          setDb((prev) => ({
            ...prev,
            settings: { ...prev.settings, ...mappedSettings },
            paymentSettings: {
              ...prev.paymentSettings,
              checkoutMode: mappedSettings.checkoutMode || prev.paymentSettings?.checkoutMode || 'direct',
            },
          }))
        }
        if (payload.new?.id === 'categories_config' && payload.new?.tagline) {
          try {
            const config = JSON.parse(payload.new.tagline)
            if (Array.isArray(config.categories) && config.categories.length > 0) {
              setDb((prev) => ({ ...prev, categories: config.categories }))
            }
          } catch (e) {
            logError('Error handling realtime categories config:', e)
          }
        }
        if (payload.new?.id === 'catalog_version') {
          clearTimeout(catalogDebounceRef.current)
          catalogDebounceRef.current = setTimeout(() => {
            if (isMounted) refreshPublicMenuAndAvailability({ force: true })
          }, 250)
        }
        if (payload.new?.id === 'delivery_config' && payload.new?.tagline) {
          try {
            const config = JSON.parse(payload.new.tagline)
            setDb((prev) => ({
              ...prev,
              deliveryZones: Array.isArray(config.zones) ? config.zones : prev.deliveryZones,
              deliverySettings: config.deliverySettings ? { ...prev.deliverySettings, ...config.deliverySettings } : prev.deliverySettings,
            }))
          } catch (e) {
            logError('Error handling realtime delivery config:', e)
          }
        }
      })
      .subscribe()

    return () => {
      isMounted = false
      clearTimeout(catalogDebounceRef.current)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      supabase.removeChannel(channel)
      liveChannelRef.current = null
    }
  }, [setDb])

  // 2. مزامنة البيانات الخاصة والموثّقة (الطلبات، العملاء، الإشعارات الخاصة) وفق سياسات RLS للجلسة الحالية فقط
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return

    if (!authUserId) {
      lastOrderCountRef.current = 0
      setDb((prev) => (prev.orders.length || prev.customers.length ? { ...prev, orders: [], customers: [] } : prev))
      return
    }

    let isMounted = true

    const fetchPrivateData = async () => {
      try {
        const [ordersRes, custsRes, notifsRes] = await Promise.all([
          supabase.from('orders').select('*').order('created_at', { ascending: false }),
          supabase.from('customers').select(CUSTOMER_SAFE_COLUMNS),
          supabase.from('customer_notifications').select('*').order('created_at', { ascending: false }).limit(100),
        ])

        if (!isMounted) return

        setDb((prev) => {
          const next = { ...prev }
          if (ordersRes.data && !ordersRes.error) {
            next.orders = ordersRes.data.map(mapDbOrder)
            lastOrderCountRef.current = next.orders.length
          }
          if (custsRes.data && !custsRes.error) {
            next.customers = custsRes.data.map(mapDbCustomer)
          }
          if (notifsRes.data && !notifsRes.error) {
            const mapped = notifsRes.data.map(mapDbNotification)
            mapped.forEach((n) => seenNotifIdsRef.current.add(n.id))
            next.notifications = mapped
          }
          return next
        })
      } catch (err) {
        logError('Supabase authenticated fetch failed:', err)
      } finally {
        if (isMounted) setLoadedAuthUserId(authUserId)
      }
    }

    fetchPrivateData()

    const privateChannel = supabase.channel(`kifaf-private-${authUserId}`)
    privateChannel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (payload) => {
        if (!isMounted) return
        if (payload.eventType === 'INSERT') {
          const newOrder = mapDbOrder(payload.new)
          setDb((prev) => {
            if (prev.orders.some((x) => x.id === newOrder.id)) return prev
            if (userRef.current?.role === 'admin') {
              try { playOrderChime() } catch {}
              notify(`طلب جديد #${newOrder.no} من ${newOrder.name}`)
            }
            lastOrderCountRef.current = prev.orders.length + 1
            return { ...prev, orders: [newOrder, ...prev.orders] }
          })
        } else if (payload.eventType === 'UPDATE') {
          const updated = mapDbOrder(payload.new)
          const pending = pendingStatusUpdatesRef.current[updated.id]
          if (pending && (pending.saving || Date.now() - pending.timestamp < 4000)) {
            updated.status = pending.status
          }
          setDb((prev) => ({
            ...prev,
            orders: prev.orders.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)),
          }))
        } else if (payload.eventType === 'DELETE') {
          setDb((prev) => ({
            ...prev,
            orders: prev.orders.filter((x) => x.id !== String(payload.old.id)),
          }))
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, (payload) => {
        if (!isMounted) return
        if (payload.eventType === 'DELETE') {
          const deletedId = String(payload.old?.id || '')
          if (deletedId) setDb((prev) => ({ ...prev, customers: prev.customers.filter((x) => x.id !== deletedId) }))
        } else if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const c = mapDbCustomer(payload.new)
          setDb((prev) => ({
            ...prev,
            customers: prev.customers.some((x) => x.id === c.id)
              ? prev.customers.map((x) => (x.id === c.id ? c : x))
              : [...prev.customers, c],
          }))
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'customer_notifications' }, (payload) => {
        if (!isMounted || !payload.new) return
        const notif = mapDbNotification(payload.new)
        setDb((prev) => {
          const list = prev.notifications || []
          if (list.some((n) => n.id === notif.id)) return prev
          return { ...prev, notifications: [notif, ...list].slice(0, 100) }
        })
        const currentUser = userRef.current
        const isMine =
          notif.targetType === 'all' ||
          (currentUser && notif.customerId && String(notif.customerId) === String(currentUser.id))
        if (isMine && !seenNotifIdsRef.current.has(notif.id)) {
          seenNotifIdsRef.current.add(notif.id)
          sendCustomerNotification({
            title: notif.title,
            body: notif.body,
            url: notif.url,
          })
        }
      })
      .subscribe()

    // فحص دوري خفيف كل 2.5 ثانية للطلبات الموثّقة فقط لضمان التزامن عند ضعف الشبكة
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
                if (userRef.current?.role === 'admin') {
                  try { playOrderChime() } catch {}
                  notify('وصل طلب جديد!')
                }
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
      supabase.removeChannel(privateChannel)
    }
  }, [authUserId, notify, setDb])

  // 3. مزامنة بيانات الإدارة الحساسة (المنتجات الكاملة، الكوبونات، المواد الخام، التحضيرات، الوصفات، وإعدادات الدفع البنكية) للأدمن فقط
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !authUserId || !isAdmin) return

    let isMounted = true

    const fetchAdminSecrets = async () => {
      try {
        const [prodsRes, couponsRes, ingsRes, prepsRes, recipesRes, payRes] = await Promise.all([
          supabase.from('products').select('*'),
          supabase.from('coupons').select('*'),
          supabase.from('ingredients').select('*'),
          supabase.from('preparations').select('*'),
          supabase.from('recipes').select('*'),
          supabase.from('settings').select('*').eq('id', 'payment_config'),
        ])
        if (!isMounted) return
        setDb((prev) => {
          const next = { ...prev }
          if (prodsRes.data && !prodsRes.error) {
            next.products = prodsRes.data.map(mapDbProduct)
          }
          if (couponsRes.data && !couponsRes.error) {
            next.coupons = couponsRes.data.map(mapDbCoupon)
          }
          if (ingsRes.data && !ingsRes.error) {
            next.ingredients = ingsRes.data.map(mapDbIngredient)
          }
          if (prepsRes.data && !prepsRes.error) {
            next.preparations = prepsRes.data.map(mapDbPreparation)
          }
          if (recipesRes.data && !recipesRes.error) {
            next.recipes = recipesRes.data.map(mapDbRecipe)
          }
          const paymentRow = payRes.data?.find((r) => r.id === 'payment_config')
          if (paymentRow?.tagline) {
            try {
              const parsedPayment = JSON.parse(paymentRow.tagline)
              if (parsedPayment && typeof parsedPayment === 'object') {
                next.paymentSettings = { ...prev.paymentSettings, ...parsedPayment }
              }
            } catch (e) {
              logError('Error parsing payment config from Supabase:', e)
            }
          }
          return next
        })
      } catch (err) {
        logError('Supabase admin data fetch failed:', err)
      }
    }

    fetchAdminSecrets()

    const adminChannel = supabase.channel(`kifaf-admin-${authUserId}`)
    adminChannel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, (payload) => {
        if (!isMounted) return
        setDb((prev) => {
          if (payload.eventType === 'DELETE') {
            return { ...prev, products: prev.products.filter((p) => p.id !== String(payload.old.id)) }
          }
          const product = mapDbProduct(payload.new)
          const existing = prev.products.find((p) => p.id === product.id)
          return {
            ...prev,
            products: existing ? prev.products.map((p) => (p.id === product.id ? product : p)) : [...prev.products, product],
          }
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'coupons' }, (payload) => {
        if (!isMounted) return
        if (payload.eventType === 'DELETE') {
          setDb((prev) => ({ ...prev, coupons: prev.coupons.filter((c) => c.id !== String(payload.old.id)) }))
        } else if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const coupon = mapDbCoupon(payload.new)
          setDb((prev) => ({
            ...prev,
            coupons: prev.coupons.some((c) => c.id === coupon.id)
              ? prev.coupons.map((c) => (c.id === coupon.id ? coupon : c))
              : [...prev.coupons, coupon],
          }))
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, (payload) => {
        if (!isMounted) return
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
            logError('Error handling realtime payment config:', e)
          }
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'preparations' }, (payload) => {
        if (!isMounted) return
        if (payload.eventType === 'DELETE') {
          setDb((prev) => ({ ...prev, preparations: prev.preparations.filter((x) => x.id !== String(payload.old.id)) }))
        } else if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const prep = mapDbPreparation(payload.new)
          setDb((prev) => ({
            ...prev,
            preparations: prev.preparations.some((x) => x.id === prep.id)
              ? prev.preparations.map((x) => (x.id === prep.id ? prep : x))
              : [...prev.preparations, prep],
          }))
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'recipes' }, (payload) => {
        if (!isMounted) return
        if (payload.eventType === 'DELETE') {
          setDb((prev) => ({ ...prev, recipes: (prev.recipes || []).filter((x) => x.id !== String(payload.old.id)) }))
        } else if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const rec = mapDbRecipe(payload.new)
          setDb((prev) => {
            const list = prev.recipes || []
            return {
              ...prev,
              recipes: list.some((x) => x.id === rec.id)
                ? list.map((x) => (x.id === rec.id ? rec : x))
                : [...list, rec],
            }
          })
        }
      })
      .subscribe()

    return () => {
      isMounted = false
      supabase.removeChannel(adminChannel)
    }
  }, [authUserId, isAdmin, setDb])

  return { pendingStatusUpdatesRef, liveChannelRef, ordersLoaded }
}
