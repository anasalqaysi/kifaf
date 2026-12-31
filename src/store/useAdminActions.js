import { supabase, isSupabaseConfigured } from '../supabase.js'
import { hashPassword, isHashedPassword, generateSecureId } from '../utils/cryptoUtils.js'
import { sendCustomerNotification } from '../utils/notifications.js'
import { DEFAULT_PAYMENT_SETTINGS } from '../utils/paymentMethods.js'
import { ingredientUnitCost, roundQty } from '../utils/costing.js'
import { normalizeProductImages } from '../utils/imageUpload.js'
import { normalizeProductAddons } from '../utils/productHelpers.js'
import { DB_STORAGE_KEY as KEY, seed } from './seed.js'
import { uid, safeSb } from './helpers.js'

export function useAdminActions({ db, user, isAdmin, setDb, patch, notify, liveChannelRef }) {
  // ---------- Generic CRUD for admin ----------
  const crud = (key) => ({
    save: async (item) => {
      if (!isAdmin) return
      // Generate once so local and cloud records always share the same ID.
      item = { ...item, id: item.id || uid() }
      if (key === 'products') {
        const { images, img } = normalizeProductImages(item)
        const addons = normalizeProductAddons(item.addons)
        const discountType = item.discountType === 'percent' || item.discountType === 'fixed' ? item.discountType : 'none'
        const discountValue = discountType === 'none' ? 0 : Math.max(0, Number(item.discountValue) || 0)
        item = {
          ...item,
          images,
          img,
          addons,
          discountType,
          discountValue,
          recipeId: item.recipeId ? String(item.recipeId) : '',
          leadTimeHours: Math.max(0, Math.round(Number(item.leadTimeHours) || 0)),
        }
      }
      if (key === 'customers' && item.pass && !isHashedPassword(item.pass)) {
        item = { ...item, pass: await hashPassword(item.pass, item.phone) }
      }
      patch((d) => {
        const list = Array.isArray(d[key]) ? d[key] : []
        return {
          [key]: list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item],
        }
      })
      if (isSupabaseConfigured) {
        if (key === 'products') {
          safeSb(supabase.from('products').upsert({
            id: item.id,
            name: item.name,
            description: item.desc || '',
            price: item.price,
            discount_type: item.discountType || 'none',
            discount_value: item.discountValue || 0,
            category: item.cat || 'iced',
            image: item.img || '',
            images: item.images || [],
            stock: item.stock || 0,
            min_stock: item.minStock || 0,
            recipe_id: item.recipeId || null,
            recipe: item.recipe || [],
            addons: item.addons || [],
            lead_time_hours: Math.max(0, Math.round(Number(item.leadTimeHours) || 0)),
          }))
        } else if (key === 'recipes') {
          safeSb(supabase.from('recipes').upsert({
            id: item.id,
            name: item.name,
            size: item.size || '',
            notes: item.notes || '',
            items: item.items || [],
          }))
        } else if (key === 'ingredients') {
          const unitCost = ingredientUnitCost(item)
          safeSb(supabase.from('ingredients').upsert({
            id: item.id,
            name: item.name,
            unit: item.unit,
            stock: item.stock || 0,
            min_stock: item.minStock || 0,
            cost_per_unit: unitCost,
            package_price: item.packagePrice || 0,
            package_size: item.packageSize || 0,
          }))
        } else if (key === 'preparations') {
          safeSb(supabase.from('preparations').upsert({
            id: item.id,
            name: item.name,
            yield_amount: item.yieldAmount || 0,
            yield_unit: item.yieldUnit || 'جرام',
            stock: item.stock || 0,
            min_stock: item.minStock || 0,
            items: item.items || [],
          }))
        } else if (key === 'coupons') {
          safeSb(supabase.from('coupons').upsert({
            id: item.id,
            code: item.code,
            type: item.type || 'percent',
            value: item.value || 0,
            min_order: item.minOrder || 0,
            active: item.active !== false,
            uses: item.uses || 0,
          }))
        } else if (key === 'customers') {
          safeSb(supabase.from('customers').upsert({
            id: item.id,
            ...(item.userId ? { user_id: item.userId } : {}),
            name: item.name,
            phone: item.phone || null,
            email: item.email || null,
            password_hash: item.pass || null,
            points: item.points || 0,
            role: item.role || 'customer',
            needs_password_change: Boolean(item.needsPasswordChange),
          }))
        }
      }
    },
    remove: (id) => {
      if (!isAdmin) return
      patch((d) => {
        const next = { [key]: (d[key] || []).filter((x) => x.id !== id) }
        if (key === 'recipes') {
          next.products = (d.products || []).map((p) => (p.recipeId === id ? { ...p, recipeId: '' } : p))
        }
        return next
      })
      if (isSupabaseConfigured && ['products', 'ingredients', 'preparations', 'recipes', 'coupons', 'customers'].includes(key)) {
        safeSb(supabase.from(key).delete().eq('id', id))
      }
    },
    adjustStock: (id, delta) => {
      if (!isAdmin) return
      const item = db[key].find((x) => x.id === id)
      if (!item) return
      const newStock = Math.max(0, roundQty((Number(item.stock) || 0) + Number(delta)))
      patch((d) => ({ [key]: d[key].map((x) => x.id === id ? { ...x, stock: newStock } : x) }))
      // Keep network writes outside React state updaters, which can run twice.
      if (isSupabaseConfigured && ['products', 'ingredients', 'preparations'].includes(key)) {
        safeSb(supabase.from(key).update({ stock: newStock }).eq('id', id))
      }
    },
  })

  const api = {
    products: crud('products'),
    ingredients: crud('ingredients'),
    preparations: crud('preparations'),
    recipes: crud('recipes'),
    coupons: crud('coupons'),
    offers: crud('offers'),
    categories: crud('categories'),
    customers: crud('customers'),
  }

  const saveSettings = async (s) => {
    if (!isAdmin) return
    patch((d) => ({ settings: { ...d.settings, ...s } }))
    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from('settings').upsert({
          id: 'default',
          name: s.name,
          whatsapp: s.whatsapp,
          hours: s.hours,
          points_per_riyal: s.pointsPerRiyal,
          redeem_points: s.redeemPoints,
          redeem_value: s.redeemValue,
        })
        if (error) console.error('Error saving settings to Supabase:', error)
      } catch (err) {
        console.error('Exception saving settings to Supabase:', err)
      }
    }
  }

  const syncDeliveryConfigToSupabase = async (zones, dSettings) => {
    if (!isSupabaseConfigured || !supabase) return
    try {
      const payload = JSON.stringify({
        zones,
        deliverySettings: dSettings,
        updatedAt: Date.now(),
      })
      const { error } = await supabase.from('settings').upsert({
        id: 'delivery_config',
        name: 'delivery_config',
        tagline: payload,
      })
      if (error) {
        console.error('Failed to sync delivery config to Supabase:', error)
      }
    } catch (e) {
      console.error('Failed to sync delivery config to Supabase:', e)
    }
  }

  const refreshDeliveryConfig = async () => {
    if (!isSupabaseConfigured || !supabase) return
    try {
      const { data, error } = await supabase.from('settings').select('*').eq('id', 'delivery_config')
      if (error || !data || data.length === 0) return
      const row = data[0]
      if (row.tagline) {
        const config = JSON.parse(row.tagline)
        setDb((prev) => ({
          ...prev,
          deliveryZones: Array.isArray(config.zones) ? config.zones : prev.deliveryZones,
          deliverySettings: config.deliverySettings ? { ...prev.deliverySettings, ...config.deliverySettings } : prev.deliverySettings,
        }))
      }
    } catch (e) {
      console.error('Failed to refresh delivery config:', e)
    }
  }

  const saveDeliveryZones = async (zones) => {
    if (!isAdmin) return
    const currentSettings = db.deliverySettings || {}
    patch(() => ({ deliveryZones: zones }))
    await syncDeliveryConfigToSupabase(zones, currentSettings)
    notify('تم حفظ نطاقات التوصيل وتحديث الأسعار بنجاح')
  }

  const saveDeliveryZone = async (zone) => {
    if (!isAdmin) return
    const current = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    const idx = current.findIndex((x) => x.id === zone.id)
    const updated = idx >= 0 ? current.map((x) => (x.id === zone.id ? zone : x)) : [...current, zone]
    const currentSettings = db.deliverySettings || {}
    patch(() => ({ deliveryZones: updated }))
    await syncDeliveryConfigToSupabase(updated, currentSettings)
    notify(`تم حفظ نطاق: ${zone.name} بنجاح`)
  }

  const deleteDeliveryZone = async (id) => {
    if (!isAdmin) return
    const current = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    const updated = current.filter((x) => x.id !== id)
    const currentSettings = db.deliverySettings || {}
    patch(() => ({ deliveryZones: updated }))
    await syncDeliveryConfigToSupabase(updated, currentSettings)
    notify('تم حذف نطاق التوصيل بنجاح')
  }

  const saveDeliverySettings = async (newSettings) => {
    if (!isAdmin) return
    const updated = { ...(db.deliverySettings || {}), ...newSettings }
    const currentZones = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    patch(() => ({ deliverySettings: updated }))
    await syncDeliveryConfigToSupabase(currentZones, updated)
    notify('تم حفظ وتثبيت موقع الفرع وإعدادات التوصيل بنجاح')
  }

  const savePaymentSettings = async (newPaymentSettings) => {
    if (!isAdmin) return
    const updated = { ...DEFAULT_PAYMENT_SETTINGS, ...(db.paymentSettings || {}), ...newPaymentSettings }
    patch(() => ({ paymentSettings: updated }))
    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from('settings').upsert({
          id: 'payment_config',
          name: 'payment_config',
          tagline: JSON.stringify({ ...updated, updatedAt: Date.now() }),
        })
        if (error) console.error('Failed to sync payment config to Supabase:', error)
      } catch (e) {
        console.error('Exception syncing payment config to Supabase:', e)
      }
    }
  }

  const sendAdminNotification = async ({
    targetType = 'all',
    customerId = null,
    customerPhone = null,
    customerName = null,
    title,
    body,
    url = '/',
    sendWhatsApp = false,
  }) => {
    if (!isAdmin) return null
    const notifItem = {
      id: `notif-${Date.now()}-${generateSecureId(6)}`,
      targetType,
      customerId,
      customerPhone,
      customerName,
      title,
      body,
      url,
      createdAt: new Date().toISOString(),
    }

    // 1. حفظ في الذاكرة المحلية فوراً
    patch((d) => ({
      notifications: [notifItem, ...(d.notifications || [])].slice(0, 100),
    }))

    // 2. الحفظ السحابي في جدول customer_notifications المستقل المحمي بـ RLS
    try {
      if (isSupabaseConfigured) {
        safeSb(
          supabase
            .from('customer_notifications')
            .insert({
              id: notifItem.id,
              target_type: targetType === 'all' ? 'all' : 'customer',
              customer_id: targetType === 'all' ? null : customerId,
              customer_phone: targetType === 'all' ? null : customerPhone,
              customer_name: targetType === 'all' ? null : customerName,
              title,
              body,
              url,
              created_at: notifItem.createdAt,
            })
        )

        // بث عبر القناة العامة للإشعارات العامة فقط (لا نُبث أرقام أو أسماء العملاء الخاصة أبداً)
        if (targetType === 'all') {
          liveChannelRef.current?.send({
            type: 'broadcast',
            event: 'customer_notification',
            payload: {
              id: notifItem.id,
              targetType: 'all',
              title,
              body,
              url,
              createdAt: notifItem.createdAt,
            },
          })
        }
      }
    } catch (e) {
      console.warn('Realtime notification broadcast error:', e)
    }

    // إرسال تنبيه في النافذة الحالية للمرسل إذا كان العميل مسجلاً بنفس الحساب
    if (targetType === 'all' || (user && (user.id === customerId || user.phone === customerPhone))) {
      sendCustomerNotification({
        title,
        body,
        url,
      })
    }

    if (sendWhatsApp && customerPhone) {
      const cleanPhone = customerPhone.replace(/^0/, '966')
      const origin = typeof window !== 'undefined' ? window.location.origin : ''
      const link = url && url !== '/' ? `${origin}${url}` : origin
      const msg = [
        `أهلاً بك عميلنا العزيز ${customerName || ''} في مقهى كفاف`,
        `*${title}*`,
        body,
        link ?`${link}` : '',
      ].filter(Boolean).join('\n\n')
      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer')
    }

    notify(
      targetType === 'all'
        ?'تم إرسال الإشعار العام لجميع العملاء بنجاح'
        : `تم إرسال الإشعار الخاص للعميل (${customerName || customerPhone}) بنجاح`
    )

    return notifItem
  }

  const resetAll = () => {
    if (!isAdmin) return
    localStorage.removeItem(KEY)
    localStorage.removeItem('kifaf.db.v3')
    const fresh = seed()
    setDb(fresh)
  }

  return {
    api,
    saveSettings,
    refreshDeliveryConfig,
    saveDeliveryZones,
    saveDeliveryZone,
    deleteDeliveryZone,
    saveDeliverySettings,
    savePaymentSettings,
    sendAdminNotification,
    resetAll,
  }
}
