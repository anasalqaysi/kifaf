import { useEffect, useCallback, useRef } from 'react'
import { supabase, isSupabaseConfigured } from '../supabase.js'
import { normalizeDigits, isValidSaudiPhone, formatSaudiPhone } from '../utils/phoneUtils.js'
import { hashPassword, verifyPassword, isCurrentPasswordHash } from '../utils/cryptoUtils.js'
import { ADMIN_PHONES } from './seed.js'
import { DEFAULT_PAYMENT_SETTINGS } from '../utils/paymentMethods.js'
import { uid, computeSessionProof, maskEmail, safeSb, CUSTOMER_SAFE_COLUMNS, logError } from './helpers.js'
import { mapDbCustomer } from './mappers.js'

const MIN_CLOUD_PASS_LEN = 6

export function useAuthActions({
  db,
  user,
  isAdmin,
  setAuthUser,
  setDb,
  patch,
  setSessionId,
  setSessionProof,
  notify,
}) {
  const loginAttemptsRef = useRef((() => {
    try {
      const saved = sessionStorage.getItem('kifaf.login_attempts')
      return saved ? JSON.parse(saved) : {}
    } catch {
      return {}
    }
  })())
  const pendingSignupRef = useRef((() => {
    try {
      const saved = sessionStorage.getItem('kifaf.pending_signup')
      if (!saved) return null
      const parsed = JSON.parse(saved)
      if (parsed && 'pass' in parsed) {
        delete parsed.pass
        sessionStorage.setItem('kifaf.pending_signup', JSON.stringify(parsed))
      }
      return parsed
    } catch {
      return null
    }
  })())
  const pendingSignupPassRef = useRef('')
  const isRecoverySessionRef = useRef((() => {
    if (typeof window === 'undefined') return false
    const hash = window.location.hash || ''
    const search = window.location.search || ''
    return /(?:^|[#&?])type=recovery(?:&|$)/.test(hash) || /(?:^|[?&])type=recovery(?:&|$)/.test(search)
  })())
  const localRecoveryCodesRef = useRef({})
  const pendingRecoveryRef = useRef(null)
  const signupInProgressRef = useRef(false)

  const setPendingSignup = (data) => {
    if (data && typeof data === 'object') {
      const { pass, ...safeData } = data
      pendingSignupPassRef.current = pass ? String(pass) : ''
      pendingSignupRef.current = safeData
      try {
        sessionStorage.setItem('kifaf.pending_signup', JSON.stringify(safeData))
      } catch {}
    } else {
      pendingSignupPassRef.current = ''
      pendingSignupRef.current = null
      try {
        sessionStorage.removeItem('kifaf.pending_signup')
      } catch {}
    }
  }

  const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim())

  const saveLoginAttempts = (nextAttempts) => {
    loginAttemptsRef.current = nextAttempts
    try {
      sessionStorage.setItem('kifaf.login_attempts', JSON.stringify(nextAttempts))
    } catch {}
  }

  const establishSession = useCallback((customer) => {
    const proof = computeSessionProof(customer)
    setSessionId(customer.id)
    setSessionProof(proof)
    try {
      sessionStorage.setItem('kifaf.session', customer.id)
      sessionStorage.setItem('kifaf.session_proof', proof)
      sessionStorage.removeItem('last_active_order_id')
      sessionStorage.removeItem('kifaf.customer_order_ids')
      localStorage.removeItem('kifaf.last_active_order_id')
      localStorage.removeItem('kifaf.customer_order_ids')
    } catch {}
  }, [setSessionId, setSessionProof])

  const clearLocalSession = useCallback(() => {
    setAuthUser(null)
    setSessionId(null)
    setSessionProof('')
    setPendingSignup(null)
    pendingRecoveryRef.current = null
    isRecoverySessionRef.current = false
    if (isSupabaseConfigured) {
      setDb((prev) => ({
        ...prev,
        customers: [],
        orders: [],
        ingredients: [],
        preparations: [],
        recipes: [],
        coupons: [],
        paymentSettings: { ...DEFAULT_PAYMENT_SETTINGS },
        notifications: (prev.notifications || []).filter((n) => n.targetType === 'all'),
      }))
    }
    try {
      sessionStorage.removeItem('kifaf.session')
      sessionStorage.removeItem('kifaf.session_proof')
      sessionStorage.removeItem('last_active_order_id')
      sessionStorage.removeItem('kifaf.customer_order_ids')
      localStorage.removeItem('kifaf.last_active_order_id')
      localStorage.removeItem('kifaf.customer_order_ids')
    } catch {}
  }, [setAuthUser, setDb, setSessionId, setSessionProof])

  const upsertLocalCustomer = useCallback((customer) => {
    setDb((prev) => ({
      ...prev,
      customers: prev.customers.some((c) => c.id === customer.id)
        ? prev.customers.map((c) => (c.id === customer.id ? customer : c))
        : [...prev.customers, customer],
    }))
  }, [setDb])

  /**
   * جلب أو إنشاء ملف العميل المربوط بـ Supabase Auth (auth.uid()) بأمان وفق سياسات RLS
   */
  const syncAuthCustomerProfile = useCallback(async (authUser, { welcomeOnCreate = false } = {}) => {
    if (!isSupabaseConfigured || !supabase || !authUser?.id) {
      return { customer: null, created: false }
    }

    const { data: existingRow, error: readErr } = await supabase
      .from('customers')
      .select(CUSTOMER_SAFE_COLUMNS)
      .eq('user_id', authUser.id)
      .maybeSingle()

    if (readErr) {
      logError('[syncAuthCustomerProfile read error]', readErr)
      return { customer: null, created: false, error: readErr }
    }

    if (existingRow) {
      const mapped = mapDbCustomer(existingRow)
      setAuthUser(authUser)
      upsertLocalCustomer(mapped)
      establishSession(mapped)
      return { customer: mapped, created: false }
    }

    const isEmailVerified = Boolean(authUser.email_confirmed_at || authUser.confirmed_at)
    const email = String(authUser.email || '').trim().toLowerCase()
    if (!isEmailVerified || !email) {
      return { customer: null, created: false }
    }

    const metaName = authUser.user_metadata?.full_name || authUser.user_metadata?.name || email.split('@')[0]
    const metaPhone = formatSaudiPhone(authUser.user_metadata?.phone || '')
    const hasValidMetaPhone = isValidSaudiPhone(metaPhone)
    const payload = {
      id: uid(),
      user_id: authUser.id,
      name: metaName,
      phone: hasValidMetaPhone ? metaPhone : null,
      email,
      password_hash: null,
      points: hasValidMetaPhone ? 20 : 0,
      role: 'customer',
      needs_password_change: false,
      welcome_bonus_claimed: hasValidMetaPhone,
    }

    let insertRes = await supabase.from('customers').insert(payload).select(CUSTOMER_SAFE_COLUMNS).single()
    if (insertRes.error?.code === '23505' && payload.phone) {
      // في حال تعارض رقم الجوال مع حساب آخر أثناء دخول OAuth، ننشئ الملف بدون جوال وبدون نقاط ترحيب حتى يضيف رقمه
      insertRes = await supabase
        .from('customers')
        .insert({ ...payload, phone: null, points: 0, welcome_bonus_claimed: false })
        .select(CUSTOMER_SAFE_COLUMNS)
        .single()
    }

    if (insertRes.error || !insertRes.data) {
      // قد يكون الصف أُنشئ للتو في استدعاء متزامن؛ نحاول جلبه مجدداً
      const retry = await supabase.from('customers').select(CUSTOMER_SAFE_COLUMNS).eq('user_id', authUser.id).maybeSingle()
      if (retry.data) {
        const mapped = mapDbCustomer(retry.data)
        setAuthUser(authUser)
        upsertLocalCustomer(mapped)
        establishSession(mapped)
        return { customer: mapped, created: false }
      }
      logError('[syncAuthCustomerProfile insert error]', insertRes.error)
      return { customer: null, created: false, error: insertRes.error }
    }

    const mapped = mapDbCustomer(insertRes.data)
    setAuthUser(authUser)
    upsertLocalCustomer(mapped)
    establishSession(mapped)
    if (welcomeOnCreate) {
      notify(
        mapped.phone
          ? 'مرحباً بك! تم تفعيل حسابك وحصلت على 20 نقطة ترحيبية'
          : 'مرحباً بك! أضف رقم جوالك في حسابك لاستلام 20 نقطة ترحيبية وتفعيل نقاط الولاء'
      )
    }
    return { customer: mapped, created: true }
  }, [establishSession, notify, setAuthUser, upsertLocalCustomer])

  // استعادة ومزامنة جلسات Supabase Auth الحقيقية (Google / Email / OTP / Password)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase?.auth) return
    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      const sessionUser = data?.session?.user
      if (sessionUser) {
        syncAuthCustomerProfile(sessionUser, { welcomeOnCreate: false })
      } else {
        clearLocalSession()
      }
    }).catch(() => {})

    const { data: sub } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!active) return
      if (event === 'PASSWORD_RECOVERY') {
        isRecoverySessionRef.current = true
      }
      if (event === 'SIGNED_OUT' || !session?.user) {
        if (!signupInProgressRef.current) {
          clearLocalSession()
        }
        return
      }
      if (signupInProgressRef.current) return
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        await syncAuthCustomerProfile(session.user, { welcomeOnCreate: event === 'SIGNED_IN' })
      }
    })

    return () => {
      active = false
      sub?.subscription?.unsubscribe?.()
    }
  }, [clearLocalSession, syncAuthCustomerProfile])

  const loginWithGoogle = async (redirectPath = '/account') => {
    if (!isSupabaseConfigured || !supabase?.auth) {
      return 'تسجيل الدخول عبر Google يتطلب تفعيل ربط Supabase في إعدادات البيئة'
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${origin}${redirectPath}`,
      },
    })
    if (error) {
      logError('[loginWithGoogle error]', error)
      return 'تعذر بدء تسجيل الدخول عبر Google، تأكد من تفعيل Google Provider في Supabase'
    }
    return null
  }

  /**
   * الخطوة 1 لفتح الحساب: التحقق من البيانات وإرسال رمز التحقق (OTP) للبريد الإلكتروني
   */
  const startSignupWithEmailOtp = async ({ name, phone, email, pass }) => {
    const cleanPhone = formatSaudiPhone(phone)
    const cleanEmail = String(email || '').trim().toLowerCase()
    const minLen = isSupabaseConfigured ? MIN_CLOUD_PASS_LEN : 4
    if (!name || !name.trim()) return { error: 'يرجى إدخال الاسم الكامل' }
    if (!isValidSaudiPhone(cleanPhone)) return { error: 'يرجى إدخال رقم جوال سعودي صحيح يبدأ بـ 05 (10 أرقام)' }
    if (!isValidEmail(cleanEmail)) return { error: 'يرجى إدخال بريد إلكتروني صحيح لإرسال رمز التحقق' }
    if (!pass || String(pass).length < minLen) {
      return { error: `كلمة المرور يجب ألا تقل عن ${minLen} خانات` }
    }
    if (!isSupabaseConfigured) {
      if (db.customers.some((c) => c.phone === cleanPhone)) return { error: 'رقم الجوال مسجّل مسبقاً، يمكنك تسجيل الدخول به' }
      if (db.customers.some((c) => c.email && c.email.toLowerCase() === cleanEmail)) {
        return { error: 'البريد الإلكتروني مسجّل مسبقاً، يمكنك تسجيل الدخول أو استعادة كلمة المرور' }
      }
    }

    const localOtp = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))
    setPendingSignup({
      name: name.trim(),
      phone: cleanPhone,
      email: cleanEmail,
      pass: String(pass),
      localOtp,
      expiresAt: Date.now() + 15 * 60 * 1000,
    })

    if (isSupabaseConfigured && supabase?.auth) {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
          data: { name: name.trim(), phone: cleanPhone },
        },
      })
      if (error) {
        logError('[startSignupWithEmailOtp error]', error)
        return { error: 'تعذر إرسال رمز التحقق للبريد الإلكتروني، تأكد من صحة البريد وإعدادات البريد (SMTP) في Supabase' }
      }
    }

    notify(`تم إرسال رمز التحقق إلى ${cleanEmail}`)
    return { ok: true, email: cleanEmail }
  }

  /**
   * الخطوة 2 لفتح الحساب: تأكيد رمز التحقق (OTP) وتثبيت كلمة المرور وإنشاء ملف العميل في Supabase
   */
  const verifySignupEmailOtp = async ({ email, code }) => {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanCode = normalizeDigits(String(code || '')).replace(/\D/g, '')
    const pending = pendingSignupRef.current

    if (!pending || pending.email !== cleanEmail) {
      return 'انتهت جلسة التسجيل، يرجى إعادة طلب رمز التحقق'
    }
    if (Date.now() > pending.expiresAt) {
      setPendingSignup(null)
      return 'انتهت صلاحية رمز التحقق، يرجى طلب رمز جديد'
    }
    if (!cleanCode || cleanCode.length < 6) {
      return 'يرجى إدخال رمز التحقق المرسل إلى بريدك الإلكتروني'
    }
    const pendingPass = pendingSignupPassRef.current
    if (!pendingPass) {
      return 'يرجى إعادة إدخال كلمة المرور وبيانات التسجيل لإكمال تفعيل الحساب'
    }

    if (isSupabaseConfigured && supabase?.auth) {
      signupInProgressRef.current = true
      try {
        let verifyRes = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanCode,
          type: 'email',
        })
        if (verifyRes.error) {
          verifyRes = await supabase.auth.verifyOtp({
            email: cleanEmail,
            token: cleanCode,
            type: 'signup',
          })
        }
        if (verifyRes.error || !verifyRes.data?.user) {
          return 'رمز التحقق غير صحيح أو منتهي الصلاحية، يرجى التأكد من الرمز المرسل لبريدك'
        }

        const verifiedUser = verifyRes.data.user
        const { error: passErr } = await supabase.auth.updateUser({
          password: pendingPass,
          data: { name: pending.name, phone: pending.phone },
        })
        if (passErr) {
          logError('[verifySignupEmailOtp updateUser error]', passErr)
          return 'تعذر تعيين كلمة المرور، تأكد أنها 6 خانات على الأقل وحاول مجدداً'
        }

        // التحقق إن كان للمستخدم ملف مسبقاً
        const { data: existingRow } = await supabase
          .from('customers')
          .select(CUSTOMER_SAFE_COLUMNS)
          .eq('user_id', verifiedUser.id)
          .maybeSingle()

        let finalCustomer
        if (existingRow) {
          finalCustomer = mapDbCustomer(existingRow)
        } else {
          const { data: inserted, error: insertErr } = await supabase
            .from('customers')
            .insert({
              id: uid(),
              user_id: verifiedUser.id,
              name: pending.name,
              phone: pending.phone,
              email: pending.email,
              password_hash: null,
              points: 20,
              role: 'customer',
              needs_password_change: false,
            })
            .select(CUSTOMER_SAFE_COLUMNS)
            .single()

          if (insertErr) {
            logError('[verifySignupEmailOtp insert customer error]', insertErr)
            if (insertErr.code === '23505') {
              return 'رقم الجوال مسجّل مسبقاً بحساب آخر، يرجى تسجيل الدخول أو استخدام رقم جوال آخر'
            }
            return 'تعذر حفظ ملف الحساب، يرجى المحاولة مجدداً'
          }
          finalCustomer = mapDbCustomer(inserted)
        }

        setPendingSignup(null)
        setAuthUser(verifiedUser)
        upsertLocalCustomer(finalCustomer)
        establishSession(finalCustomer)
        notify('تم توثيق بريدك الإلكتروني بنجاح! حصلت على 20 نقطة ترحيبية')
        return null
      } finally {
        signupInProgressRef.current = false
      }
    }

    // وضع التشغيل المحلي (بدون Supabase)
    if (cleanCode !== pending.localOtp) {
      return 'رمز التحقق غير صحيح'
    }

    const hashedPassword = await hashPassword(pendingPass, pending.phone)
    const c = {
      id: uid(),
      userId: null,
      name: pending.name,
      phone: pending.phone,
      email: pending.email,
      pass: hashedPassword,
      points: 20,
      role: 'customer',
      createdAt: Date.now(),
      needsPasswordChange: false,
    }

    setPendingSignup(null)
    patch((d) => ({ customers: [...d.customers, c] }))
    establishSession(c)
    notify('تم توثيق بريدك الإلكتروني بنجاح! حصلت على 20 نقطة ترحيبية')
    return null
  }

  // إنشاء حساب محلي مباشر (يُستخدم في الوضع غير المتصل/الاختبارات فقط)
  const signup = async ({ name, phone, email = '', pass }) => {
    if (isSupabaseConfigured) {
      return 'يرجى إنشاء الحساب عبر رمز التحقق للبريد الإلكتروني أو Google'
    }
    const cleanPhone = formatSaudiPhone(phone)
    const cleanEmail = String(email || '').trim().toLowerCase()
    if (!isValidSaudiPhone(cleanPhone)) return 'يرجى إدخال رقم جوال سعودي صحيح يبدأ بـ 05 (10 أرقام)'
    if (db.customers.some((c) => c.phone === cleanPhone)) return 'رقم الجوال مسجّل مسبقاً، يمكنك تسجيل الدخول به'
    if (cleanEmail && db.customers.some((c) => c.email && c.email.toLowerCase() === cleanEmail)) {
      return 'البريد الإلكتروني مسجّل مسبقاً، يمكنك تسجيل الدخول به'
    }
    if (!name || !name.trim()) return 'يرجى إدخال الاسم'
    if (!pass || String(pass).length < 4) return 'كلمة المرور يجب ألا تقل عن 4 خانات'

    const hashedPassword = await hashPassword(pass, cleanPhone)
    const c = {
      id: uid(),
      name: name.trim(),
      phone: cleanPhone,
      email: cleanEmail,
      pass: hashedPassword,
      points: 20,
      role: 'customer',
      createdAt: Date.now(),
      needsPasswordChange: false,
    }

    patch((d) => ({ customers: [...d.customers, c] }))
    establishSession(c)
    notify('مرحباً بك! حصلت على 20 نقطة ترحيبية')
    return null
  }

  const login = async ({ phone, email, identifier, pass }) => {
    const rawId = String(identifier || email || phone || '').trim()
    const isEmailLogin = rawId.includes('@')
    const cleanEmail = isEmailLogin ? rawId.toLowerCase() : ''
    const cleanPhone = isEmailLogin ? '' : formatSaudiPhone(rawId)
    const throttleKey = isEmailLogin ? cleanEmail : cleanPhone
    const rawPass = String(pass || '').trim()
    const now = Date.now()

    const attempt = loginAttemptsRef.current[throttleKey] || { count: 0, lockedUntil: 0 }
    if (attempt.lockedUntil > now) {
      const remainingSecs = Math.ceil((attempt.lockedUntil - now) / 1000)
      return `تم إيقاف محاولات الدخول مؤقتاً لحماية الحساب من التخمين. يرجى الانتظار ${remainingSecs} ثانية.`
    }

    // وضع السحابة: المصادقة الحقيقية عبر Supabase Auth فقط
    if (isSupabaseConfigured && supabase?.auth) {
      if (!isEmailLogin || !isValidEmail(cleanEmail)) {
        return 'يرجى تسجيل الدخول باستخدام البريد الإلكتروني المسجل أو عبر Google'
      }
      if (!rawPass) {
        return 'يرجى إدخال كلمة المرور'
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: rawPass,
      })

      if (error || !data?.user) {
        const nextCount = attempt.count + 1
        if (nextCount >= 5) {
          saveLoginAttempts({ ...loginAttemptsRef.current, [throttleKey]: { count: 0, lockedUntil: now + 60000 } })
          return 'تم إيقاف محاولات الدخول مؤقتاً لمدة دقيقة بسبب تكرار كلمة المرور الخاطئة لحماية حسابك.'
        }
        saveLoginAttempts({ ...loginAttemptsRef.current, [throttleKey]: { count: nextCount, lockedUntil: 0 } })
        if (String(error?.message || '').toLowerCase().includes('email not confirmed')) {
          return 'البريد الإلكتروني غير مفعّل بعد، يرجى إكمال التفعيل أو استعادة كلمة المرور'
        }
        return `بيانات الدخول غير صحيحة، يرجى التأكد من البريد الإلكتروني وكلمة المرور (المحاولات المتبقية: ${5 - nextCount})`
      }

      const { customer } = await syncAuthCustomerProfile(data.user, { welcomeOnCreate: false })
      if (!customer) {
        await supabase.auth.signOut().catch(() => {})
        return 'لم يتم العثور على ملف حساب مرتبط بهذا البريد الإلكتروني، يرجى إنشاء حساب جديد أو التواصل مع الإدارة'
      }

      const nextAttempts = { ...loginAttemptsRef.current }
      delete nextAttempts[throttleKey]
      saveLoginAttempts(nextAttempts)
      return null
    }

    // الوضع المحلي (بدون Supabase)
    const c = db.customers.find((x) =>
      isEmailLogin
        ? (x.email && x.email.toLowerCase() === cleanEmail)
        : x.phone === cleanPhone
    )
    const isMatch = c ? await verifyPassword(rawPass, c.pass, c.phone) : false

    if (!c || !isMatch) {
      const nextCount = attempt.count + 1
      if (nextCount >= 5) {
        saveLoginAttempts({ ...loginAttemptsRef.current, [throttleKey]: { count: 0, lockedUntil: now + 60000 } })
        return 'تم إيقاف محاولات الدخول مؤقتاً لمدة دقيقة بسبب تكرار كلمة المرور الخاطئة لحماية حسابك.'
      }
      saveLoginAttempts({ ...loginAttemptsRef.current, [throttleKey]: { count: nextCount, lockedUntil: 0 } })
      return `بيانات الدخول غير صحيحة، يرجى التأكد من البيانات وكلمة المرور (المحاولات المتبقية: ${5 - nextCount})`
    }

    let effectiveCustomer = c
    if (!isCurrentPasswordHash(c.pass)) {
      const upgraded = await hashPassword(rawPass, c.phone)
      effectiveCustomer = { ...c, pass: upgraded }
      patch((d) => ({
        customers: d.customers.map((x) => (x.id === c.id ? effectiveCustomer : x)),
      }))
    }

    const nextAttempts = { ...loginAttemptsRef.current }
    delete nextAttempts[throttleKey]
    saveLoginAttempts(nextAttempts)
    establishSession(effectiveCustomer)
    return null
  }

  const logout = () => {
    clearLocalSession()
    if (isSupabaseConfigured && supabase?.auth) {
      supabase.auth.signOut().catch(() => {})
    }
  }

  /**
   * إرسال رمز ورابط استعادة كلمة المرور للبريد الإلكتروني المسجل للعميل
   */
  const requestEmailPasswordReset = async ({ emailOrPhone }) => {
    const raw = String(emailOrPhone || '').trim()
    if (!raw) return { error: 'يرجى إدخال البريد الإلكتروني المسجل' }
    const isEmailInput = raw.includes('@')

    if (isSupabaseConfigured && supabase?.auth) {
      if (!isEmailInput || !isValidEmail(raw)) {
        return { error: 'يرجى إدخال البريد الإلكتروني المسجل بحسابك لإرسال رمز الاستعادة' }
      }
      const cleanEmail = raw.toLowerCase()
      pendingRecoveryRef.current = { email: cleanEmail }
      const origin = typeof window !== 'undefined' ? window.location.origin : ''
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${origin}/reset-password`,
      })
      if (error) {
        logError('[requestEmailPasswordReset error]', error)
        return { error: 'تعذر إرسال رسالة الاستعادة حالياً، يرجى التحقق من إعدادات البريد (SMTP) في Supabase' }
      }
      notify('إذا كان البريد الإلكتروني مسجلاً لدينا، فقد تم إرسال رمز ورابط الاستعادة')
      return { ok: true, maskedEmail: maskEmail(cleanEmail) }
    }

    // الوضع المحلي (بدون Supabase)
    let targetCustomer = null
    if (isEmailInput) {
      const cleanEmail = raw.toLowerCase()
      targetCustomer = db.customers.find((c) => c.email && c.email.toLowerCase() === cleanEmail)
    } else {
      const cleanPhone = formatSaudiPhone(raw)
      targetCustomer = db.customers.find((c) => c.phone === cleanPhone)
    }

    const genericDisplay = isEmailInput ? maskEmail(raw) : 'بريدك الإلكتروني المسجل'
    if (!targetCustomer || !targetCustomer.email) {
      pendingRecoveryRef.current = null
      notify('إذا كان الحساب مسجلاً ومربوطاً ببريد إلكتروني، فقد تم إرسال رمز ورابط الاستعادة')
      return { ok: true, maskedEmail: genericDisplay }
    }

    const targetEmail = targetCustomer.email.toLowerCase()
    const localCode = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))
    localRecoveryCodesRef.current[targetEmail] = {
      code: localCode,
      customerId: targetCustomer.id,
      expiresAt: Date.now() + 15 * 60 * 1000,
    }
    pendingRecoveryRef.current = { email: targetEmail }
    notify('إذا كان الحساب مسجلاً ومربوطاً ببريد إلكتروني، فقد تم إرسال رمز ورابط الاستعادة')
    return { ok: true, maskedEmail: genericDisplay }
  }

  /**
   * التحقق من رمز الاستعادة (أو جلسة رابط الاستعادة) وتعيين كلمة المرور الجديدة
   */
  const confirmEmailPasswordReset = async ({ email, code = '', newPass, viaRecoveryLink = false }) => {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const resolvedEmail = cleanEmail || pendingRecoveryRef.current?.email || ''
    const cleanCode = normalizeDigits(String(code || '')).replace(/\D/g, '')
    const newP = String(newPass || '').trim()
    const minLen = isSupabaseConfigured ? MIN_CLOUD_PASS_LEN : 4

    if (!newP || newP.length < minLen) {
      return `كلمة المرور الجديدة يجب ألا تقل عن ${minLen} خانات`
    }

    if (isSupabaseConfigured && supabase?.auth) {
      let activeUser = null
      if (!viaRecoveryLink) {
        if (!resolvedEmail) {
          return 'انتهت جلسة الاستعادة، يرجى إعادة طلب رمز الاستعادة'
        }
        if (!cleanCode || cleanCode.length < 6) {
          return 'يرجى إدخال رمز التحقق المرسل لبريدك الإلكتروني'
        }
        let verifyRes = await supabase.auth.verifyOtp({
          email: resolvedEmail,
          token: cleanCode,
          type: 'recovery',
        })
        if (verifyRes.error) {
          verifyRes = await supabase.auth.verifyOtp({
            email: resolvedEmail,
            token: cleanCode,
            type: 'email',
          })
        }
        if (verifyRes.error || !verifyRes.data?.user) {
          return 'رمز التحقق غير صحيح أو منتهي الصلاحية'
        }
        activeUser = verifyRes.data.user
      } else {
        if (!isRecoverySessionRef.current) {
          return 'جلسة الاستعادة غير صالحة. يرجى فتح الرابط المرسل لبريدك الإلكتروني أو إدخال رمز التحقق.'
        }
        const { data: sessionData, error: sessionErr } = await supabase.auth.getSession()
        const sessionUser = sessionData?.session?.user
        const sessionEmail = sessionUser?.email?.toLowerCase() || ''
        if (sessionErr || !sessionUser || !sessionEmail) {
          return 'انتهت صلاحية رابط الاستعادة أو لم يتم فتح الصفحة من رابط البريد الإلكتروني'
        }
        if (cleanEmail && sessionEmail !== cleanEmail) {
          return 'جلسة الاستعادة لا تطابق البريد الإلكتروني المدخل، يرجى فتح الرابط من بريدك مجدداً'
        }
        activeUser = sessionUser
      }

      const { error: updateErr } = await supabase.auth.updateUser({ password: newP })
      if (updateErr) {
        logError('[confirmEmailPasswordReset updateUser error]', updateErr)
        return 'تعذر تحديث كلمة المرور في جلسة الاستعادة، تأكد أنها 6 خانات على الأقل أو اطلب رمزاً جديداً'
      }
      isRecoverySessionRef.current = false
      supabase.auth.signOut({ scope: 'others' }).catch(() => {})

      const { customer } = await syncAuthCustomerProfile(activeUser, { welcomeOnCreate: false })
      if (customer) {
        safeSb(supabase.from('customers').update({ needs_password_change: false }).eq('id', customer.id))
      }
      pendingRecoveryRef.current = null
      notify('تم تعيين كلمة المرور الجديدة وتسجيل دخولك بنجاح!')
      return null
    }

    // الوضع المحلي (بدون Supabase)
    if (viaRecoveryLink) {
      return 'رابط الاستعادة يتطلب الاتصال بالخادم، يرجى إدخال رمز التحقق المرسل'
    }
    const rec = resolvedEmail ? localRecoveryCodesRef.current[resolvedEmail] : null
    if (!rec || Date.now() > rec.expiresAt || rec.code !== cleanCode) {
      return 'رمز التحقق غير صحيح أو منتهي الصلاحية'
    }
    const targetCustomer = db.customers.find((c) => c.id === rec.customerId) || null
    if (!targetCustomer) {
      return 'لم يتم العثور على الحساب المرتبط بهذا البريد الإلكتروني'
    }

    const hashedNewP = await hashPassword(newP, targetCustomer.phone)
    const updatedCustomer = { ...targetCustomer, pass: hashedNewP, needsPasswordChange: false }

    patch((d) => ({
      customers: d.customers.map((c) => (c.id === targetCustomer.id ? updatedCustomer : c)),
    }))
    if (resolvedEmail) delete localRecoveryCodesRef.current[resolvedEmail]
    pendingRecoveryRef.current = null
    establishSession(updatedCustomer)
    notify('تم تعيين كلمة المرور الجديدة وتسجيل دخولك بنجاح!')
    return null
  }

  const updateCustomerPassword = async ({ customerId, currentPass, newPass, isForced = false }) => {
    try {
      if (!user || (user.id !== customerId && !isAdmin)) return 'غير مصرح بهذه العملية'
      const cust = db.customers.find((c) => c.id === customerId)
      if (!cust) return 'المستخدم غير موجود'
      const curP = String(currentPass || '').trim()
      const newP = String(newPass || '').trim()
      const minLen = isSupabaseConfigured ? MIN_CLOUD_PASS_LEN : 4

      if (!newP || newP.length < minLen) {
        return `كلمة المرور الجديدة يجب ألا تقل عن ${minLen} خانات`
      }

      if (isSupabaseConfigured && supabase?.auth) {
        if (user.id !== customerId) {
          return 'تغيير كلمة المرور لحساب آخر يتم عبر إرسال رابط الاستعادة لبريده الإلكتروني'
        }
        const canForce = isForced && cust.needsPasswordChange
        if (!canForce) {
          if (!curP) return 'يرجى إدخال كلمة المرور الحالية'
          if (curP === newP) return 'كلمة المرور الجديدة يجب أن تكون مختلفة عن الحالية'
          const { error: verifyErr } = await supabase.auth.signInWithPassword({
            email: cust.email,
            password: curP,
          })
          if (verifyErr) {
            return 'كلمة المرور الحالية غير صحيحة'
          }
        }
        const { error: updErr } = await supabase.auth.updateUser({ password: newP })
        if (updErr) {
          logError('[updateCustomerPassword auth error]', updErr)
          return 'تعذر تحديث كلمة المرور، تأكد أنها 6 خانات على الأقل وتختلف عن السابقة'
        }
        supabase.auth.signOut({ scope: 'others' }).catch(() => {})
        safeSb(supabase.from('customers').update({ needs_password_change: false }).eq('id', customerId))
        patch((d) => ({
          customers: d.customers.map((c) => (c.id === customerId ? { ...c, needsPasswordChange: false } : c)),
        }))
        notify('تم تحديث كلمة المرور وحفظها بحسابك بنجاح')
        return null
      }

      // الوضع المحلي (بدون Supabase)
      const canForce = isForced && cust.needsPasswordChange
      if (!canForce) {
        const isCurrentValid = await verifyPassword(curP, cust.pass, cust.phone)
        if (!isCurrentValid) {
          return 'كلمة المرور الحالية غير صحيحة'
        }
      }
      const isSame = await verifyPassword(newP, cust.pass, cust.phone)
      if (isSame) {
        return 'كلمة المرور الجديدة يجب أن تكون مختلفة عن الحالية'
      }

      const hashedNewP = await hashPassword(newP, cust.phone)
      const updatedCustomer = { ...cust, pass: hashedNewP, needsPasswordChange: false }

      patch((d) => ({
        customers: d.customers.map((c) => (c.id === customerId ? updatedCustomer : c)),
      }))
      if (user.id === customerId) {
        const newProof = computeSessionProof(updatedCustomer)
        setSessionProof(newProof)
        try { sessionStorage.setItem('kifaf.session_proof', newProof) } catch {}
      }

      notify('تم تحديث كلمة المرور وحفظها بحسابك بنجاح')
      return null
    } catch (err) {
      logError('[updateCustomerPassword error]', err)
      return 'حدث خطأ أثناء حفظ كلمة المرور'
    }
  }

  const resetPassword = async ({ phone, pass }) => {
    try {
      if (!isAdmin) return 'غير مصرح بإعادة تعيين كلمة المرور إلا عبر الإدارة'
      if (isSupabaseConfigured) {
        return 'في وضع السحابة، يتم استعادة كلمة المرور عبر إرسال رابط/رمز الاستعادة للبريد الإلكتروني'
      }
      const cleanPhone = formatSaudiPhone(phone)
      if (ADMIN_PHONES.includes(cleanPhone)) {
        return 'لا يمكن إعادة تعيين كلمة مرور الإدارة بهذه الطريقة'
      }
      const custIndex = db.customers.findIndex((x) => x.phone === cleanPhone)
      if (custIndex === -1) return 'رقم الجوال غير مسجل لدينا'
      if (db.customers[custIndex]?.role === 'admin') {
        return 'لا يمكن إعادة تعيين كلمة مرور الإدارة بهذه الطريقة'
      }
      const p = String(pass || '').trim()
      if (!p || p.length < 6) return 'كلمة المرور المؤقتة يجب ألا تقل عن 6 خانات'

      const hashedP = await hashPassword(p, cleanPhone)
      patch((d) => ({
        customers: d.customers.map((c, i) => (i === custIndex ? { ...c, pass: hashedP, needsPasswordChange: true } : c)),
      }))

      notify('تم تغيير كلمة المرور بنجاح! يمكنك الآن تسجيل الدخول')
      return null
    } catch (err) {
      logError('[resetPassword error]', err)
      return 'حدث خطأ أثناء إعادة تعيين كلمة المرور'
    }
  }

  const updateCustomerProfile = async ({ name, phone }) => {
    try {
      if (!user) return 'يرجى تسجيل الدخول أولاً'
      const cleanName = String(name !== undefined ? name : user.name || '').trim()
      const cleanPhone = formatSaudiPhone(phone)

      if (!cleanName) return 'يرجى إدخال الاسم الكامل'
      if (!isValidSaudiPhone(cleanPhone)) {
        return 'يرجى إدخال رقم جوال سعودي صحيح يبدأ بـ 05 (10 أرقام)'
      }

      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('customers')
          .update({ name: cleanName, phone: cleanPhone })
          .eq('id', user.id)
          .select(CUSTOMER_SAFE_COLUMNS)
          .single()

        if (error) {
          logError('[updateCustomerProfile error]', error)
          if (error.code === '23505') {
            return 'رقم الجوال مسجّل مسبقاً بحساب آخر، يرجى استخدام رقم آخر'
          }
          return 'تعذر حفظ رقم الجوال، يرجى المحاولة مجدداً'
        }

        const mapped = mapDbCustomer(data)
        const earnedWelcomeBonus = !user.welcomeBonusClaimed && !user.phone && mapped.points > (Number(user.points) || 0)
        upsertLocalCustomer(mapped)
        if (supabase.auth) {
          supabase.auth.updateUser({ data: { name: cleanName, phone: cleanPhone } }).catch(() => {})
        }
        notify(
          earnedWelcomeBonus
            ? 'تم حفظ رقم جوالك وإضافة 20 نقطة ترحيبية وتفعيل نقاط الولاء لحسابك!'
            : 'تم حفظ رقم الجوال وبيانات الحساب بنجاح'
        )
        return null
      }

      if (db.customers.some((c) => c.id !== user.id && c.phone === cleanPhone)) {
        return 'رقم الجوال مسجّل مسبقاً بحساب آخر'
      }
      const grantOfflineBonus = !user.welcomeBonusClaimed && !isValidSaudiPhone(user.phone || '')
      patch((d) => ({
        customers: d.customers.map((c) => (
          c.id === user.id
            ? {
              ...c,
              name: cleanName,
              phone: cleanPhone,
              points: (Number(c.points) || 0) + (grantOfflineBonus ? 20 : 0),
              welcomeBonusClaimed: true,
            }
            : c
        )),
      }))
      notify(
        grantOfflineBonus
          ? 'تم حفظ رقم جوالك وإضافة 20 نقطة ترحيبية وتفعيل نقاط الولاء لحسابك!'
          : 'تم حفظ رقم الجوال وبيانات الحساب بنجاح'
      )
      return null
    } catch (err) {
      logError('[updateCustomerProfile exception]', err)
      return 'حدث خطأ أثناء حفظ البيانات'
    }
  }

  return {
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
  }
}
