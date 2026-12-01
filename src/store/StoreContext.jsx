import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { isSupabaseConfigured } from '../supabase.js'
import { formatAmount } from '../utils/pricing.js'
import { getMaxServings } from '../utils/inventory.js'
import { ADMIN_PHONES, DB_STORAGE_KEY as KEY, loadDb as load } from './seed.js'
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
      ? { ...initial, products: [], ingredients: [], coupons: [], offers: [], customers: [], orders: [] }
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

  // حفظ محلي فوري عند أي تغيير (بدون تخزين بيانات العملاء أو الطلبات الحساسة محلياً في وضع السحابة)
  useEffect(() => {
    try {
      const toPersist = isSupabaseConfigured
        ? { ...db, customers: [], orders: [] }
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

  const { pendingStatusUpdatesRef, liveChannelRef } = useSupabaseSync({
    setDb,
    user,
    authUserId: authUser?.id || null,
    notify,
  })

  // حساب توفر المنتج الحقيقي بناءً على مخزون المواد الخام
  const getProductAvailability = useCallback((p) => {
    if (!p) return { available: false, maxServings: 0, limitingIngredient: null }
    const recipe = p.recipe || []
    if (recipe.length === 0) {
      const stock = Number(p.stock) || 0
      return { available: stock > 0, maxServings: stock, limitingIngredient: null }
    }
    const { maxServings: recipeServings, limitingIngredient } = getMaxServings(recipe, db.ingredients || [])
    const productStock = p.stock !== undefined ? Number(p.stock) : Infinity
    const maxServings = Math.min(productStock, recipeServings)
    return {
      available: maxServings > 0,
      maxServings,
      limitingIngredient,
    }
  }, [db.ingredients])

  // ---------- Cart ----------
  const addToCart = (p) => {
    setCart((c) => {
      const ex = c.find((i) => i.id === p.id)
      const qty = (ex?.qty || 0) + 1
      const avail = getProductAvailability(p)

      if (qty > avail.maxServings) {
        if (avail.maxServings <= 0) {
          notify(`عذراً، نفدت المواد الخام المطلوبة لـ ${p.name}`)
        } else {
          notify(`الكمية المتاحة لا تكفي (المتوفر: ${avail.maxServings} قطعة)`)
        }
        return c
      }

      notify(`أُضيف: ${p.name}`)
      return ex ? c.map((i) => (i.id === p.id ? { ...i, qty } : i)) : [...c, { id: p.id, qty: 1 }]
    })
  }

  const setQty = (id, qty) => {
    setCart((c) => {
      if (qty <= 0) return c.filter((i) => i.id !== id)
      const p = db.products.find((x) => x.id === id)
      if (p) {
        const avail = getProductAvailability(p)
        if (qty > avail.maxServings) {
          notify(`الحد الأقصى المتاح حالياً هو ${avail.maxServings} قطعة`)
          return c.map((i) => (i.id === id ? { ...i, qty: avail.maxServings } : i))
        }
      }
      return c.map((i) => (i.id === id ? { ...i, qty } : i))
    })
  }

  const cartLines = cart.map((i) => ({ ...i, p: db.products.find((p) => p.id === i.id) })).filter((l) => l.p)
  const cartCount = cart.reduce((s, i) => s + i.qty, 0)
  const cartSubtotal = cartLines.reduce((s, l) => s + l.p.price * l.qty, 0)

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
    placeOrder,
    produceProductBatch,
    consumeIngredientsDirectly,
    whatsappLink,
    setOrderStatus,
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
  } = useAdminActions({ db, user, isAdmin, setDb, patch, notify, liveChannelRef })

  const value = {
    db, user, isAdmin, cart, cartLines, cartCount, cartSubtotal, cartOpen, setCartOpen, toast,
    addToCart, setQty, signup, login, logout, resetPassword, updateCustomerPassword, updateCustomerProfile,
    loginWithGoogle, startSignupWithEmailOtp, verifySignupEmailOtp, requestEmailPasswordReset, confirmEmailPasswordReset,
    applyCoupon, placeOrder, whatsappLink,
    setOrderStatus, api, saveSettings, resetAll, notify,
    getProductAvailability, produceProductBatch, consumeIngredientsDirectly,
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
