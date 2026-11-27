import { useEffect, useCallback, useRef } from 'react'
import { supabase, isSupabaseConfigured } from '../supabase.js'
import { normalizeDigits, isValidSaudiPhone, formatSaudiPhone } from '../utils/phoneUtils.js'
import { hashPassword, verifyPassword, generateSecureId } from '../utils/cryptoUtils.js'
import { ADMIN_PHONES } from './seed.js'
import { uid, computeSessionProof, safeSb } from './helpers.js'

export function useAuthActions({ db, user, isAdmin, setDb, patch, setSessionId, setSessionProof, notify }) {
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
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })())
  const localRecoveryCodesRef = useRef({})

  const setPendingSignup = (data) => {
    pendingSignupRef.current = data
    try {
      if (data) sessionStorage.setItem('kifaf.pending_signup', JSON.stringify(data))
      else sessionStorage.removeItem('kifaf.pending_signup')
    } catch {}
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
      localStorage.removeItem('kifaf.last_active_order_id')
      localStorage.removeItem('kifaf.customer_order_ids')
    } catch {}
  }, [setSessionId, setSessionProof])

  // مزامنة تسجيل الدخول عبر Google OAuth أو جلسات Supabase Auth
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase?.auth?.onAuthStateChange) return
    const { data: sub } = supabase.auth.onAuthStateChange(async (event, session) => {
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user) {
        const authUser = session.user
        const email = String(authUser.email || '').trim().toLowerCase()
        if (!email) return
        setDb((prev) => {
          const existing = prev.customers.find(
            (c) => (c.userId && c.userId === authUser.id) || (c.email && c.email.toLowerCase() === email)
          )
          if (existing) {
            setTimeout(() => establishSession(existing), 0)
            return prev
          }
          const metaName = authUser.user_metadata?.full_name || authUser.user_metadata?.name || email.split('@')[0]
          const metaPhone = formatSaudiPhone(authUser.user_metadata?.phone || '')
          const newCust = {
            id: uid(),
            userId: authUser.id,
            name: metaName,
            phone: isValidSaudiPhone(metaPhone) ? metaPhone : '',
            email,
            pass: `sha256:${generateSecureId(64)}`,
            points: 20,
            role: 'customer',
            createdAt: Date.now(),
            needsPasswordChange: false,
          }
          safeSb(supabase.from('customers').upsert({
            id: newCust.id,
            user_id: authUser.id,
            name: newCust.name,
            phone: newCust.phone || null,
            email: newCust.email,
            password_hash: newCust.pass,
            points: newCust.points,
            role: newCust.role,
            needs_password_change: false,
          }))
          setTimeout(() => {
            establishSession(newCust)
            notify('مرحباً بك عبر Google! رُبط حسابك بنجاح')
          }, 0)
          return { ...prev, customers: [...prev.customers, newCust] }
        })
      }
    })
    return () => sub?.subscription?.unsubscribe?.()
  }, [establishSession, notify, setDb])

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
      console.error('[loginWithGoogle error]', error)
      return 'تعذر بدء تسجيل الدخول عبر Google، تأكد من تفعيل Google Provider في Supabase'
    }
    return null
  }

  /**
   * الخطوة 1 لفتح الحساب: التحقق من البيانات وإرسال رمز التحقق (OTP) للبريد الإلكتروني لمنع الإيميلات الوهمية
   */
  const startSignupWithEmailOtp = async ({ name, phone, email, pass }) => {
    const cleanPhone = formatSaudiPhone(phone)
    const cleanEmail = String(email || '').trim().toLowerCase()
    if (!name || !name.trim()) return { error: 'يرجى إدخال الاسم الكامل' }
    if (!isValidSaudiPhone(cleanPhone)) return { error: 'يرجى إدخال رقم جوال سعودي صحيح يبدأ بـ 05 (10 أرقام)' }
    if (!isValidEmail(cleanEmail)) return { error: 'يرجى إدخال بريد إلكتروني صحيح لإرسال رمز التحقق' }
    if (db.customers.some((c) => c.phone === cleanPhone)) return { error: 'رقم الجوال مسجّل مسبقاً، يمكنك تسجيل الدخول به' }
    if (db.customers.some((c) => c.email && c.email.toLowerCase() === cleanEmail)) {
      return { error: 'البريد الإلكتروني مسجّل مسبقاً، يمكنك تسجيل الدخول أو استعادة كلمة المرور' }
    }
    if (!pass || String(pass).length < 4) return { error: 'كلمة المرور يجب ألا تقل عن 4 خانات' }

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
        console.error('[startSignupWithEmailOtp error]', error)
        return { error: 'تعذر إرسال رمز التحقق للبريد الإلكتروني، تأكد من صحة البريد وإعدادات SMTP في Supabase' }
      }
    }

    notify(`تم إرسال رمز التحقق إلى ${cleanEmail}`)
    return { ok: true, email: cleanEmail }
  }

  /**
   * الخطوة 2 لفتح الحساب: تأكيد رمز التحقق (OTP) المرسل للإيميل وإنشاء الحساب رسمياً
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

    let verifiedUserId = null
    if (isSupabaseConfigured && supabase?.auth) {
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
      if (verifyRes.error) {
        return 'رمز التحقق غير صحيح أو منتهي الصلاحية، يرجى التأكد من الرمز المرسل لبريدك'
      }
      verifiedUserId = verifyRes.data?.user?.id || null
      await supabase.auth.updateUser({ password: pending.pass }).catch(() => {})
    } else if (cleanCode !== pending.localOtp) {
      return 'رمز التحقق غير صحيح'
    }

    const hashedPassword = await hashPassword(pending.pass, pending.phone)
    const c = {
      id: uid(),
      userId: verifiedUserId,
      name: pending.name,
      phone: pending.phone,
      email: pending.email,
      pass: hashedPassword,
      points: 20,
      role: ADMIN_PHONES.includes(pending.phone) ? 'admin' : 'customer',
      createdAt: Date.now(),
      needsPasswordChange: false,
    }

    setPendingSignup(null)
    patch((d) => ({ customers: [...d.customers, c] }))
    establishSession(c)
    notify('تم توثيق بريدك الإلكتروني بنجاح! حصلت على 20 نقطة ترحيبية')

    if (isSupabaseConfigured && supabase) {
      safeSb(supabase.from('customers').upsert({
        id: c.id,
        user_id: verifiedUserId,
        name: c.name,
        phone: c.phone,
        email: c.email,
        password_hash: c.pass,
        points: c.points,
        role: c.role,
        needs_password_change: false,
      }))
    }
    return null
  }

  const signup = async ({ name, phone, email = '', pass }) => {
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
      role: ADMIN_PHONES.includes(cleanPhone) ? 'admin' : 'customer',
      createdAt: Date.now(),
      needsPasswordChange: false,
    }

    patch((d) => ({ customers: [...d.customers, c] }))
    establishSession(c)
    notify('مرحباً بك! حصلت على 20 نقطة ترحيبية')

    // حفظ العميل في Supabase مع كلمة المرور المشفرة
    if (isSupabaseConfigured && supabase) {
      safeSb(supabase.from('customers').upsert({
        id: c.id,
        name: c.name,
        phone: c.phone,
        email: c.email || null,
        password_hash: c.pass,
        points: c.points,
        role: c.role,
        needs_password_change: false,
      }))
    }

    return null
  }

  const login = async ({ phone, email, identifier, pass }) => {
    const rawId = String(identifier || phone || email || '').trim()
    const isEmailLogin = rawId.includes('@')
    const cleanPhone = isEmailLogin ? '' : formatSaudiPhone(rawId)
    const cleanEmail = isEmailLogin ? rawId.toLowerCase() : ''
    const throttleKey = isEmailLogin ? cleanEmail : cleanPhone
    const rawPass = String(pass || '').trim()
    const now = Date.now()

    const attempt = loginAttemptsRef.current[throttleKey] || { count: 0, lockedUntil: 0 }

    if (attempt.lockedUntil > now) {
      const remainingSecs = Math.ceil((attempt.lockedUntil - now) / 1000)
      return `تم إيقاف محاولات الدخول مؤقتاً لحماية الحساب من التخمين. يرجى الانتظار ${remainingSecs} ثانية.`
    }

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

    // ترقية تلقائية لأي كلمة مرور قديمة مخزنة كنص صريح إلى تجزئة مشفرة في Supabase
    let effectiveCustomer = c
    if (!String(c.pass).startsWith('sha256:')) {
      const upgraded = await hashPassword(rawPass, c.phone)
      effectiveCustomer = { ...c, pass: upgraded }
      patch((d) => ({
        customers: d.customers.map((x) => (x.id === c.id ? effectiveCustomer : x)),
      }))
      if (isSupabaseConfigured && supabase) {
        safeSb(supabase.from('customers').update({ password_hash: upgraded }).eq('id', c.id))
      }
    }

    const nextAttempts = { ...loginAttemptsRef.current }
    delete nextAttempts[throttleKey]
    saveLoginAttempts(nextAttempts)
    establishSession(effectiveCustomer)
    return null
  }

  const logout = () => {
    setSessionId(null)
    setSessionProof('')
    if (isSupabaseConfigured && supabase?.auth) {
      supabase.auth.signOut().catch(() => {})
    }
    try {
      sessionStorage.removeItem('kifaf.session')
      sessionStorage.removeItem('kifaf.session_proof')
      sessionStorage.removeItem('last_active_order_id')
      localStorage.removeItem('kifaf.last_active_order_id')
      localStorage.removeItem('kifaf.customer_order_ids')
    } catch {}
  }

  /**
   * إرسال رمز ورابط استعادة كلمة المرور للبريد الإلكتروني المسجل للعميل
   */
  const requestEmailPasswordReset = async ({ emailOrPhone }) => {
    const raw = String(emailOrPhone || '').trim()
    if (!raw) return { error: 'يرجى إدخال البريد الإلكتروني أو رقم الجوال المسجل' }
    let targetCustomer = null
    if (raw.includes('@')) {
      const cleanEmail = raw.toLowerCase()
      targetCustomer = db.customers.find((c) => c.email && c.email.toLowerCase() === cleanEmail)
    } else {
      const cleanPhone = formatSaudiPhone(raw)
      targetCustomer = db.customers.find((c) => c.phone === cleanPhone)
    }
    if (!targetCustomer) {
      return { error: 'لم نجد حساباً مسجلاً بهذه البيانات، يرجى التأكد من البريد الإلكتروني أو رقم الجوال' }
    }
    if (!targetCustomer.email) {
      return { error: 'هذا الحساب غير مربوط ببريد إلكتروني بعد' }
    }

    const targetEmail = targetCustomer.email.toLowerCase()
    const localCode = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))
    localRecoveryCodesRef.current[targetEmail] = {
      code: localCode,
      customerId: targetCustomer.id,
      expiresAt: Date.now() + 15 * 60 * 1000,
    }

    if (isSupabaseConfigured && supabase?.auth) {
      const origin = typeof window !== 'undefined' ? window.location.origin : ''
      const { error } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: `${origin}/reset-password?email=${encodeURIComponent(targetEmail)}`,
      })
      if (error) {
        console.error('[requestEmailPasswordReset error]', error)
        return { error: 'تعذر إرسال رسالة الاستعادة حالياً، يرجى التحقق من إعدادات البريد (SMTP) في Supabase' }
      }
    }

    notify('تم إرسال رمز ورابط استعادة كلمة المرور إلى بريدك الإلكتروني')
    return { ok: true, email: targetEmail }
  }

  /**
   * التحقق من رمز الاستعادة (أو جلسة رابط الاستعادة) وتعيين كلمة المرور الجديدة للعميل
   */
  const confirmEmailPasswordReset = async ({ email, code = '', newPass, viaRecoveryLink = false }) => {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanCode = normalizeDigits(String(code || '')).replace(/\D/g, '')
    const newP = String(newPass || '').trim()

    if (!newP || newP.length < 4) {
      return 'كلمة المرور الجديدة يجب ألا تقل عن 4 خانات'
    }

    let targetCustomer = cleanEmail
      ? db.customers.find((c) => c.email && c.email.toLowerCase() === cleanEmail)
      : null

    if (isSupabaseConfigured && supabase?.auth) {
      if (!viaRecoveryLink) {
        if (!cleanCode || cleanCode.length < 6) {
          return 'يرجى إدخال رمز التحقق المرسل لبريدك الإلكتروني'
        }
        let verifyRes = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanCode,
          type: 'recovery',
        })
        if (verifyRes.error) {
          verifyRes = await supabase.auth.verifyOtp({
            email: cleanEmail,
            token: cleanCode,
            type: 'email',
          })
        }
        if (verifyRes.error) {
          return 'رمز التحقق غير صحيح أو منتهي الصلاحية'
        }
      } else {
        const { data: sessionData } = await supabase.auth.getSession()
        const sessionEmail = sessionData?.session?.user?.email?.toLowerCase()
        if (sessionEmail && !targetCustomer) {
          targetCustomer = db.customers.find((c) => c.email && c.email.toLowerCase() === sessionEmail)
        }
      }
      await supabase.auth.updateUser({ password: newP }).catch(() => {})
    } else if (!viaRecoveryLink) {
      const rec = localRecoveryCodesRef.current[cleanEmail]
      if (!rec || Date.now() > rec.expiresAt || rec.code !== cleanCode) {
        return 'رمز التحقق غير صحيح أو منتهي الصلاحية'
      }
    }

    if (!targetCustomer) {
      return 'لم يتم العثور على الحساب المرتبط بهذا البريد الإلكتروني'
    }

    const hashedNewP = await hashPassword(newP, targetCustomer.phone)
    const updatedCustomer = { ...targetCustomer, pass: hashedNewP, needsPasswordChange: false }

    patch((d) => ({
      customers: d.customers.map((c) => (c.id === targetCustomer.id ? updatedCustomer : c)),
    }))

    if (isSupabaseConfigured && supabase) {
      safeSb(supabase.from('customers').update({
        password_hash: hashedNewP,
        needs_password_change: false,
      }).eq('id', targetCustomer.id))
    }

    delete localRecoveryCodesRef.current[cleanEmail]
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

      const canForce = isForced && cust.needsPasswordChange
      if (!canForce) {
        const isCurrentValid = await verifyPassword(curP, cust.pass, cust.phone)
        if (!isCurrentValid) {
          return 'كلمة المرور الحالية غير صحيحة'
        }
      }
      if (!newP || newP.length < 4) {
        return 'كلمة المرور الجديدة يجب ألا تقل عن 4 خانات'
      }
      const isSame = await verifyPassword(newP, cust.pass, cust.phone)
      if (isSame) {
        return 'كلمة المرور الجديدة يجب أن تكون مختلفة عن الحالية'
      }

      const hashedNewP = await hashPassword(newP, cust.phone)
      const updatedCustomer = { ...cust, pass: hashedNewP, needsPasswordChange: false }

      patch((d) => ({
        customers: d.customers.map((c) =>
          c.id === customerId ? updatedCustomer : c
        ),
      }))
      if (user.id === customerId) {
        const newProof = computeSessionProof(updatedCustomer)
        setSessionProof(newProof)
        try { sessionStorage.setItem('kifaf.session_proof', newProof) } catch {}
      }

      if (isSupabaseConfigured && supabase) {
        safeSb(supabase.from('customers').update({
          password_hash: hashedNewP,
          needs_password_change: false,
        }).eq('id', customerId))
      }

      notify('تم تحديث كلمة المرور وحفظها بحسابك بنجاح')
      return null
    } catch (err) {
      console.error('[updateCustomerPassword error]', err)
      return 'حدث خطأ أثناء حفظ كلمة المرور'
    }
  }

  const resetPassword = async ({ phone, pass }) => {
    try {
      if (!isAdmin) return 'غير مصرح بإعادة تعيين كلمة المرور إلا عبر الإدارة'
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
        customers: d.customers.map((c, i) => i === custIndex ? { ...c, pass: hashedP, needsPasswordChange: true } : c),
      }))

      if (isSupabaseConfigured && supabase) {
        safeSb(supabase.from('customers').update({
          password_hash: hashedP,
          needs_password_change: true,
        }).eq('phone', cleanPhone))
      }

      notify('تم تغيير كلمة المرور بنجاح! يمكنك الآن تسجيل الدخول')
      return null
    } catch (err) {
      console.error('[resetPassword error]', err)
      return 'حدث خطأ أثناء إعادة تعيين كلمة المرور'
    }
  }

  return {
    signup,
    login,
    logout,
    resetPassword,
    updateCustomerPassword,
    loginWithGoogle,
    startSignupWithEmailOtp,
    verifySignupEmailOtp,
    requestEmailPasswordReset,
    confirmEmailPasswordReset,
  }
}
