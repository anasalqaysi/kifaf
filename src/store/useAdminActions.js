import { supabase, isSupabaseConfigured } from '../supabase.js'
import { hashPassword, isHashedPassword } from '../utils/cryptoUtils.js'
import { DEFAULT_PAYMENT_SETTINGS, sanitizeStoreWhatsapp } from '../utils/paymentMethods.js'
import { ingredientUnitCost, roundQty } from '../utils/costing.js'
import { normalizeProductImages } from '../utils/imageUpload.js'
import { normalizeProductAddons } from '../utils/productHelpers.js'
import { DB_STORAGE_KEY as KEY, seed } from './seed.js'
import { uid, safeSb, logError } from './helpers.js'

export function useAdminActions({ db, isAdmin, setDb, patch, notify }) {
  const syncCategoriesToSupabase = async (categories) => {
    if (!isSupabaseConfigured || !supabase) return { ok: true }
    try {
      const { error } = await supabase.from('settings').upsert({
        id: 'categories_config',
        name: 'categories_config',
        tagline: JSON.stringify({ categories, updatedAt: Date.now() }),
      })
      if (error) {
        logError('Failed to sync categories config to Supabase:', error)
        return { ok: false, error }
      }
      return { ok: true }
    } catch (error) {
      logError('Exception syncing categories config to Supabase:', error)
      return { ok: false, error }
    }
  }

  // ---------- Generic CRUD for admin ----------
  const crud = (key) => ({
    save: async (item) => {
      if (!isAdmin) return { ok: false, error: new Error('غير مصرح بهذه العملية') }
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
      const prevList = Array.isArray(db[key]) ? db[key] : []
      const nextList = prevList.some((x) => x.id === item.id)
        ? prevList.map((x) => (x.id === item.id ? item : x))
        : [...prevList, item]
      patch(() => ({ [key]: nextList }))

      if (isSupabaseConfigured) {
        let res = { error: null }
        if (key === 'categories') {
          const catRes = await syncCategoriesToSupabase(nextList)
          if (!catRes.ok) res = { error: catRes.error }
        } else if (key === 'products') {
          res = await safeSb(supabase.from('products').upsert({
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
            active: item.active !== false,
            lead_time_hours: Math.max(0, Math.round(Number(item.leadTimeHours) || 0)),
          }))
        } else if (key === 'recipes') {
          res = await safeSb(supabase.from('recipes').upsert({
            id: item.id,
            name: item.name,
            size: item.size || '',
            notes: item.notes || '',
            items: item.items || [],
          }))
        } else if (key === 'ingredients') {
          const unitCost = ingredientUnitCost(item)
          res = await safeSb(supabase.from('ingredients').upsert({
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
          res = await safeSb(supabase.from('preparations').upsert({
            id: item.id,
            name: item.name,
            yield_amount: item.yieldAmount || 0,
            yield_unit: item.yieldUnit || 'جرام',
            stock: item.stock || 0,
            min_stock: item.minStock || 0,
            items: item.items || [],
          }))
        } else if (key === 'coupons') {
          res = await safeSb(supabase.from('coupons').upsert({
            id: item.id,
            code: item.code,
            type: item.type || 'percent',
            value: item.value || 0,
            min_order: item.minOrder || 0,
            active: item.active !== false,
            uses: item.uses || 0,
            max_uses: item.maxUses ? Number(item.maxUses) : null,
            expires_at: item.expiresAt || null,
            one_per_customer: Boolean(item.onePerCustomer),
          }))
        } else if (key === 'customers') {
          res = await safeSb(supabase.from('customers').upsert({
            id: item.id,
            ...(item.userId ? { user_id: item.userId } : {}),
            name: item.name,
            phone: item.phone || null,
            email: item.email || null,
            ...(item.pass ? { password_hash: item.pass } : {}),
            points: item.points || 0,
            role: item.role || 'customer',
            needs_password_change: Boolean(item.needsPasswordChange),
          }))
        }

        if (res?.error) {
          patch(() => ({ [key]: prevList }))
          notify('تعذر حفظ التغييرات على الخادم، تحقق من اتصالك وحاول مجدداً')
          return { ok: false, error: res.error }
        }
      }
      return { ok: true, item }
    },
    remove: async (id) => {
      if (!isAdmin) return { ok: false, error: new Error('غير مصرح بهذه العملية') }
      const prevList = Array.isArray(db[key]) ? db[key] : []
      if (key === 'categories' && prevList.length <= 1) {
        notify('لا يمكن حذف آخر تصنيف، يجب الإبقاء على تصنيف واحد على الأقل')
        return { ok: false }
      }
      const prevProducts = key === 'recipes' ? (db.products || []) : null
      const nextList = prevList.filter((x) => x.id !== id)
      patch((d) => {
        const next = { [key]: (d[key] || []).filter((x) => x.id !== id) }
        if (key === 'recipes') {
          next.products = (d.products || []).map((p) => (p.recipeId === id ? { ...p, recipeId: '' } : p))
        }
        return next
      })
      if (isSupabaseConfigured) {
        let res = { error: null }
        if (key === 'categories') {
          const catRes = await syncCategoriesToSupabase(nextList)
          if (!catRes.ok) res = { error: catRes.error }
        } else if (['products', 'ingredients', 'preparations', 'recipes', 'coupons', 'customers'].includes(key)) {
          res = await safeSb(supabase.from(key).delete().eq('id', id))
        }
        if (res?.error) {
          patch(() => (prevProducts ? { [key]: prevList, products: prevProducts } : { [key]: prevList }))
          notify('تعذر الحذف على الخادم، تحقق من اتصالك وحاول مجدداً')
          return { ok: false, error: res.error }
        }
      }
      return { ok: true }
    },
    adjustStock: async (id, delta) => {
      if (!isAdmin) return { ok: false, error: new Error('غير مصرح بهذه العملية') }
      const prevList = Array.isArray(db[key]) ? db[key] : []
      const item = prevList.find((x) => x.id === id)
      if (!item) return { ok: false }
      const newStock = Math.max(0, roundQty((Number(item.stock) || 0) + Number(delta)))
      patch((d) => ({ [key]: d[key].map((x) => x.id === id ? { ...x, stock: newStock } : x) }))
      // Keep network writes outside React state updaters, and use atomic relative RPC in cloud mode.
      if (isSupabaseConfigured && ['products', 'ingredients', 'preparations'].includes(key)) {
        const res = await safeSb(supabase.rpc('admin_adjust_stock', { p_table: key, p_id: id, p_delta: Number(delta) }))
        if (res?.error) {
          patch(() => ({ [key]: prevList }))
          notify('تعذر تحديث المخزون على الخادم، تحقق من اتصالك وحاول مجدداً')
          return { ok: false, error: res.error }
        }
      }
      return { ok: true, stock: newStock }
    },
  })

  const api = {
    products: crud('products'),
    ingredients: crud('ingredients'),
    preparations: crud('preparations'),
    recipes: crud('recipes'),
    coupons: crud('coupons'),
    categories: crud('categories'),
    customers: crud('customers'),
  }

  const saveSettings = async (s) => {
    if (!isAdmin) return false
    const prevSettings = db.settings
    const cleanWhatsapp = sanitizeStoreWhatsapp(s.whatsapp)
    patch((d) => ({ settings: { ...d.settings, ...s, whatsapp: cleanWhatsapp } }))
    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from('settings').upsert({
          id: 'default',
          name: s.name,
          whatsapp: cleanWhatsapp,
          address: s.address || '',
          email: s.email || '',
          tiktok: s.tiktok || '',
          license_no: s.licenseNo || '',
          tax_note: s.taxNote || '',
          hours: s.hours,
          points_per_riyal: s.pointsPerRiyal,
          welcome_points: Math.max(0, Math.round(Number(s.welcomePoints) || 0)),
          redeem_points: s.redeemPoints,
          redeem_value: s.redeemValue,
          checkout_mode: s.checkoutMode || db.paymentSettings?.checkoutMode || 'direct',
        })
        if (error) {
          logError('Error saving settings to Supabase:', error)
          patch(() => ({ settings: prevSettings }))
          notify('تعذر حفظ الإعدادات على الخادم، تحقق من اتصالك وحاول مجدداً')
          return false
        }
      } catch (err) {
        logError('Exception saving settings to Supabase:', err)
        patch(() => ({ settings: prevSettings }))
        notify('تعذر حفظ الإعدادات على الخادم، تحقق من اتصالك وحاول مجدداً')
        return false
      }
    }
    return true
  }

  const syncDeliveryConfigToSupabase = async (zones, dSettings) => {
    if (!isSupabaseConfigured || !supabase) return { ok: true }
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
        logError('Failed to sync delivery config to Supabase:', error)
        return { ok: false, error }
      }
      return { ok: true }
    } catch (e) {
      logError('Failed to sync delivery config to Supabase:', e)
      return { ok: false, error: e }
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
      logError('Failed to refresh delivery config:', e)
    }
  }

  const saveDeliveryZone = async (zone) => {
    if (!isAdmin) return false
    const current = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    const idx = current.findIndex((x) => x.id === zone.id)
    const updated = idx >= 0 ? current.map((x) => (x.id === zone.id ? zone : x)) : [...current, zone]
    const currentSettings = db.deliverySettings || {}
    patch(() => ({ deliveryZones: updated }))
    const res = await syncDeliveryConfigToSupabase(updated, currentSettings)
    if (!res.ok) {
      patch(() => ({ deliveryZones: current }))
      notify('تعذر حفظ نطاق التوصيل على الخادم، تحقق من اتصالك وحاول مجدداً')
      return false
    }
    notify(`تم حفظ نطاق: ${zone.name} بنجاح`)
    return true
  }

  const deleteDeliveryZone = async (id) => {
    if (!isAdmin) return false
    const current = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    const updated = current.filter((x) => x.id !== id)
    const currentSettings = db.deliverySettings || {}
    patch(() => ({ deliveryZones: updated }))
    const res = await syncDeliveryConfigToSupabase(updated, currentSettings)
    if (!res.ok) {
      patch(() => ({ deliveryZones: current }))
      notify('تعذر حذف نطاق التوصيل على الخادم، تحقق من اتصالك وحاول مجدداً')
      return false
    }
    notify('تم حذف نطاق التوصيل بنجاح')
    return true
  }

  const saveDeliverySettings = async (newSettings) => {
    if (!isAdmin) return false
    const prevSettings = db.deliverySettings || {}
    const updated = { ...prevSettings, ...newSettings }
    const currentZones = Array.isArray(db.deliveryZones) ? db.deliveryZones : []
    patch(() => ({ deliverySettings: updated }))
    const res = await syncDeliveryConfigToSupabase(currentZones, updated)
    if (!res.ok) {
      patch(() => ({ deliverySettings: prevSettings }))
      notify('تعذر حفظ إعدادات التوصيل على الخادم، تحقق من اتصالك وحاول مجدداً')
      return false
    }
    notify('تم حفظ وتثبيت موقع الفرع وإعدادات التوصيل بنجاح')
    return true
  }

  const savePaymentSettings = async (newPaymentSettings) => {
    if (!isAdmin) return false
    const prevPayment = db.paymentSettings || {}
    const updated = { ...DEFAULT_PAYMENT_SETTINGS, ...prevPayment, ...newPaymentSettings }
    const checkoutMode = updated.checkoutMode === 'gateway' ? 'gateway' : 'direct'
    patch((d) => ({
      paymentSettings: { ...updated, checkoutMode },
      settings: { ...d.settings, checkoutMode },
    }))
    if (isSupabaseConfigured && supabase) {
      try {
        const [payRes, modeRes] = await Promise.all([
          supabase.from('settings').upsert({
            id: 'payment_config',
            name: 'payment_config',
            tagline: JSON.stringify({ ...updated, checkoutMode, updatedAt: Date.now() }),
          }),
          supabase.from('settings').update({ checkout_mode: checkoutMode }).eq('id', 'default'),
        ])
        if (payRes.error || modeRes.error) {
          logError('Failed to sync payment config to Supabase:', payRes.error || modeRes.error)
          patch((d) => ({
            paymentSettings: prevPayment,
            settings: { ...d.settings, checkoutMode: prevPayment.checkoutMode || 'direct' },
          }))
          notify('تعذر حفظ إعدادات الدفع على الخادم، تحقق من اتصالك وحاول مجدداً')
          return false
        }
      } catch (e) {
        logError('Exception syncing payment config to Supabase:', e)
        patch((d) => ({
          paymentSettings: prevPayment,
          settings: { ...d.settings, checkoutMode: prevPayment.checkoutMode || 'direct' },
        }))
        notify('تعذر حفظ إعدادات الدفع على الخادم، تحقق من اتصالك وحاول مجدداً')
        return false
      }
    }
    return true
  }

  const resetAll = () => {
    if (!isAdmin) return
    localStorage.removeItem(KEY)
    const fresh = seed()
    setDb(fresh)
  }

  return {
    api,
    saveSettings,
    refreshDeliveryConfig,
    saveDeliveryZone,
    deleteDeliveryZone,
    saveDeliverySettings,
    savePaymentSettings,
    resetAll,
  }
}
