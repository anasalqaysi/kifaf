import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { isSupabaseConfigured } from '../supabase.js'
import { formatAmount } from '../utils/pricing.js'
import { getMaxServings } from '../utils/inventory.js'
import {
  resolveProductRecipe,
  getAddonRecipeItems,
  getCartLineKey,
  computeCartLineUnitPrice,
} from '../utils/productHelpers.js'
import { ADMIN_PHONES, DB_STORAGE_KEY as KEY, loadDb as load } from './seed.js'
import { DEFAULT_PAYMENT_SETTINGS } from '../utils/paymentMethods.js'
import { uid, computeSessionProof, STATUSES } from './helpers.js'
import { useSupabaseSync } from './useSupabaseSync.js'
import { useAuthActions } from './useAuthActions.js'
import { useOrderActions } from './useOrderActions.js'
import { useAdminActions } from './useAdminActions.js'

export { normalizeDigits, isValidSaudiPhone, formatSaudiPhone } from '../utils/phoneUtils.js'
export { ADMIN_PHONES } from './seed.js'
export { STATUSES }

/**
 * طبقة البيانات: تدعم إدارة المنتجات والمواد الخام ووصفات التحضير ونسب الاستهلاك
 * مع ربط سحابي فوري ومباشر بـ Supabase (قاعدة بيانات PostgreSQL + Realtime + Auth)
 */

const Ctx = createContext(null)
export const useStore = () => useContext(Ctx)

export function StoreProvider({ children }) {
  const [db, setDb] = useState(() => {
    const initial = load()
    // عند الربط السحابي نبدأ بقوائم نظيفة وتُجلب البيانات الفعلية حصراً من Supabase
    return isSupabaseConfigured
      ? {
          ...initial,
          products: [],
          productAvailability: {},
          ingredients: [],
          preparations: [],
          recipes: [],
          coupons: [],
          offers: [],
          customers: [],
          orders: [],
          notifications: [],
          paymentSettings: { ...DEFAULT_PAYMENT_SETTINGS },
        }
      : initial
  })
  const [authUser, setAuthUser] = useState(null)
  const [cart, setCart] = useState(() => {
    try {
      const saved = sessionStorage.getItem('kifaf.cart')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  const [cartOpen, setCartOpen] = useState(() => {
    try {
      return sessionStorage.getItem('kifaf.cart_open') === '1'
    } catch {
      return false
    }
  })
  const [toast, setToast] = useState(null)
  const placingOrderRef = useRef(false)

  // حفظ السلة وحالتها في التخزين المؤقت لتجنب فقدانها عند تحديث الصفحة
  useEffect(() => {
    try {
      sessionStorage.setItem('kifaf.cart', JSON.stringify(cart))
      sessionStorage.setItem('kifaf.cart_open', cartOpen ? '1' : '0')
    } catch {}
  }, [cart, cartOpen])

  // عزل جلسة تسجيل الدخول لكل نافذة/متصفح على حدة
  const [sessionId, setSessionId] = useState(() => {
    try {
      return sessionStorage.getItem('kifaf.session') || null
    } catch {
      return null
    }
  })
  const [sessionProof, setSessionProof] = useState(() => {
    try {
      return sessionStorage.getItem('kifaf.session_proof') || ''
    } catch {
      return ''
    }
  })

  const notify = useCallback((msg) => {
    setToast({ msg, id: uid() })
    setTimeout(() => setToast(null), 2800)
  }, [])

  const candidateUser = isSupabaseConfigured
    ? (authUser ? (db.customers.find((c) => c.userId === authUser.id) || null) : null)
    : (db.customers.find((c) => c.id === sessionId) || null)

  const isAdminCandidate = isSupabaseConfigured
    ? Boolean(candidateUser && candidateUser.role === 'admin' && authUser && candidateUser.userId === authUser.id)
    : Boolean(candidateUser && (candidateUser.role === 'admin' || ADMIN_PHONES.includes(candidateUser.phone)))

  const expectedProof = computeSessionProof(candidateUser)
  const hasValidSessionProof = Boolean(candidateUser && expectedProof && sessionProof === expectedProof)

  const user = isSupabaseConfigured
    ? (candidateUser && hasValidSessionProof ? candidateUser : null)
    : (candidateUser
      ? (isAdminCandidate
        ? (hasValidSessionProof ? candidateUser : null)
        : (!expectedProof || hasValidSessionProof ? candidateUser : null))
      : null)

  const isAdmin = Boolean(user && isAdminCandidate && hasValidSessionProof)

  const patch = useCallback((fn) => setDb((d) => ({ ...d, ...fn(d) })), [])

  // حفظ محلي فوري عند أي تغيير (بدون تخزين بيانات العملاء أو الطلبات أو الإعدادات الإدارية الحساسة في وضع السحابة)
  useEffect(() => {
    try {
      const toPersist = isSupabaseConfigured
        ? {
            ...db,
            customers: [],
            orders: [],
            ingredients: [],
            preparations: [],
            recipes: [],
            coupons: [],
            paymentSettings: { ...DEFAULT_PAYMENT_SETTINGS },
            notifications: [],
          }
        : db
      localStorage.setItem(KEY, JSON.stringify(toPersist))
    } catch {}
  }, [db])

  // مزامنة فورية في نفس المتصفح عبر storage event (في الوضع المحلي فقط)
  useEffect(() => {
    if (isSupabaseConfigured) return
    const handleStorage = (e) => {
      if (e.key === KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue)
          setDb((prev) => ({
            ...prev,
            ...parsed,
          }))
        } catch {}
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const { pendingStatusUpdatesRef } = useSupabaseSync({
    setDb,
    user,
    authUserId: authUser?.id || null,
    notify,
  })

  // حساب توفر المنتج الحقيقي بناءً على مخزون المواد الخام ونصف المصنّعة (والوصفة الحية والإضافات المرتبطة)
  const getProductAvailability = useCallback((p, selectedAddons = []) => {
    if (!p) return { available: false, maxServings: 0, limitingIngredient: null }

    // للزوار والعملاء في وضع السحابة (حيث تخضع المكونات والوصفات لـ RLS خاص بالأدمن)، نعتمد على دالة التوفر العامة
    if (isSupabaseConfigured && (db.ingredients || []).length === 0 && (db.preparations || []).length === 0) {
      const rpcEntry = db.productAvailability?.[p.id]
      if (rpcEntry) {
        const maxServings = Math.max(0, Number(rpcEntry.maxServings) || 0)
        return {
          available: Boolean(rpcEntry.available) && maxServings > 0,
          maxServings,
          limitingIngredient: null,
        }
      }
      const stock = Math.max(0, Number(p.stock) || 0)
      return { available: stock > 0, maxServings: stock, limitingIngredient: null }
    }

    const recipe = resolveProductRecipe(p, db.recipes || [])
    const addonItems = getAddonRecipeItems(selectedAddons)
    const combined = [...recipe, ...addonItems]

    if (recipe.length === 0) {
      const stock = Number(p.stock) || 0
      if (addonItems.length === 0) {
        return { available: stock > 0, maxServings: stock, limitingIngredient: null }
      }
      const addonAvail = getMaxServings(addonItems, db.ingredients || [], db.preparations || [])
      const maxServings = Math.min(stock, addonAvail.maxServings)
      return {
        available: maxServings > 0,
        maxServings,
        limitingIngredient: addonAvail.maxServings < stock ? addonAvail.limitingIngredient : null,
      }
    }

    const { maxServings, limitingIngredient } = getMaxServings(combined, db.ingredients || [], db.preparations || [])
    return {
      available: maxServings > 0,
      maxServings,
      limitingIngredient,
    }
  }, [db.ingredients, db.preparations, db.recipes, db.productAvailability])

  // ---------- Cart ----------
  const addToCart = (p, selectedAddons = []) => {
    const cleanAddons = Array.isArray(selectedAddons) ? selectedAddons : []
    const addonIds = cleanAddons.map((a) => String(a.id))
    const lineKey = getCartLineKey(p.id, addonIds)

    setCart((c) => {
      const ex = c.find((i) => (i.key || String(i.id)) === lineKey)
      const qty = (ex?.qty || 0) + 1
      const avail = getProductAvailability(p, cleanAddons)

      if (qty > avail.maxServings) {
        if (avail.maxServings <= 0) {
          notify(`عذراً، نفدت المواد الخام المطلوبة لـ ${p.name}`)
        } else {
          notify(`الكمية المتاحة لا تكفي (المتوفر: ${avail.maxServings} قطعة)`)
        }
        return c
      }

      notify(`أُضيف: ${p.name}`)
      return ex
        ? c.map((i) => ((i.key || String(i.id)) === lineKey ? { ...i, qty } : i))
        : [...c, { key: lineKey, id: p.id, qty: 1, addonIds }]
    })
  }

  const setQty = (lineKeyOrId, qty) => {
    const targetKey = String(lineKeyOrId)
    setCart((c) => {
      const matches = (i) => (i.key || String(i.id)) === targetKey
      if (qty <= 0) return c.filter((i) => !matches(i))
      const entry = c.find(matches)
      const p = entry ? db.products.find((x) => x.id === entry.id) : null
      if (p) {
        const selectedAddons = (entry.addonIds || [])
          .map((aid) => (p.addons || []).find((a) => String(a.id) === String(aid)))
          .filter(Boolean)
        const avail = getProductAvailability(p, selectedAddons)
        if (qty > avail.maxServings) {
          notify(`الحد الأقصى المتاح حالياً هو ${avail.maxServings} قطعة`)
          return c.map((i) => (matches(i) ? { ...i, qty: avail.maxServings } : i))
        }
      }
      return c.map((i) => (matches(i) ? { ...i, qty } : i))
    })
  }

  const cartLines = cart
    .map((i) => {
      const p = db.products.find((prod) => prod.id === i.id)
      if (!p) return null
      const selectedAddons = (i.addonIds || [])
        .map((aid) => (p.addons || []).find((a) => String(a.id) === String(aid)))
        .filter(Boolean)
      const unitPrice = computeCartLineUnitPrice(p, selectedAddons)
      return {
        ...i,
        key: i.key || String(i.id),
        p,
        selectedAddons,
        unitPrice,
      }
    })
    .filter(Boolean)
  const cartCount = cart.reduce((s, i) => s + i.qty, 0)
  const cartSubtotal = Math.round(cartLines.reduce((s, l) => s + l.unitPrice * l.qty, 0) * 100) / 100

  const {
    signup,
    login,
    logout,
    resetPassword,
    updateCustomerPassword,
    updateCustomerProfile,
    loginWithGoogle,
    startSignupWithEmailOtp,
    verifySignupEmailOtp,
    requestEmailPasswordReset,
    confirmEmailPasswordReset,
  } = useAuthActions({
    db,
    user,
    isAdmin,
    setAuthUser,
    setDb,
    patch,
    setSessionId,
    setSessionProof,
    notify,
  })

  const {
    applyCoupon,
    validateCoupon,
    placeOrder,
    producePreparationBatch,
    whatsappLink,
    setOrderStatus,
    cancelMyOrder,
  } = useOrderActions({
    db,
    user,
    isAdmin,
    cartLines,
    cartSubtotal,
    setCart,
    patch,
    notify,
    getProductAvailability,
    placingOrderRef,
    pendingStatusUpdatesRef,
  })

  const {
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
  } = useAdminActions({ db, user, isAdmin, setDb, patch, notify })

  const value = {
    db, user, isAdmin, cart, cartLines, cartCount, cartSubtotal, cartOpen, setCartOpen, toast,
    addToCart, setQty, signup, login, logout, resetPassword, updateCustomerPassword, updateCustomerProfile,
    loginWithGoogle, startSignupWithEmailOtp, verifySignupEmailOtp, requestEmailPasswordReset, confirmEmailPasswordReset,
    applyCoupon, validateCoupon, placeOrder, whatsappLink,
    setOrderStatus, cancelMyOrder, api, saveSettings, resetAll, notify,
    getProductAvailability, producePreparationBatch,
    saveDeliveryZones, saveDeliveryZone, deleteDeliveryZone, saveDeliverySettings, refreshDeliveryConfig,
    savePaymentSettings,
    sendAdminNotification,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const money = (n) => (
  <span className="money" dir="ltr">
    <span className="riyal-symbol" role="img" aria-label="ريال سعودي" />
    <bdi>{formatAmount(n)}</bdi>
  </span>
)
