import { useState } from 'react'
import { useStore } from '../store.jsx'
import { useOverlay } from './useOverlay.js'

/* ---------------- نافذة إلزامية لتغيير كلمة المرور المؤقتة لحماية خصوصية العميل ---------------- */
export function ForceChangePasswordModal({ user }) {
  const { updateCustomerPassword, logout } = useStore()
  const dialogRef = useOverlay()
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSave = async (e) => {
    e.preventDefault()
    setErr('')
    const p = String(newPass || '').trim()
    const cp = String(confirmPass || '').trim()
    if (!p || p.length < 4) {
      setErr('كلمة المرور يجب أن لا تقل عن 4 خانات')
      return
    }
    if (p !== cp) {
      setErr('كلمتا المرور غير متطابقتين')
      return
    }
    setLoading(true)
    try {
      const errorMsg = await updateCustomerPassword({
        customerId: user?.id,
        newPass: p,
        isForced: true,
      })
      if (errorMsg) {
        setErr(errorMsg)
      }
    } catch {
      setErr('حدث خطأ أثناء حفظ كلمة المرور')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="modal"
      style={{
        zIndex: 9999,
        background: 'rgba(0, 0, 0, 0.82)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      role="dialog"
      aria-modal="true"
    >
      <div ref={dialogRef} tabIndex={-1} className="box" aria-label="تعيين كلمة مرور جديدة" style={{ maxWidth: 440, width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 16 }}>
          <h3 style={{ fontSize: 18, marginBottom: 8, color: 'var(--cream)' }}>
            تعيين كلمة مرور جديدة وخاصة بك
          </h3>
          <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6, margin: 0 }}>
            أهلاً بك <strong>{user.name}</strong>! لقد دخلت باستخدام كلمة مرور مؤقتة للاستعادة.
            حفاظاً على سرية وخصوصية حسابك، يرجى تعيين كلمة مرور دائمة خاصة بك لا يعرفها أحد غيرك للمتابعة.
          </p>
        </div>

        <form onSubmit={handleSave} className="form">
          <div>
            <label>كلمة المرور الجديدة</label>
            <input
              type="password"
              required
              autoFocus
              placeholder="••••••••"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
            />
          </div>

          <div>
            <label>تأكيد كلمة المرور الجديدة</label>
            <input
              type="password"
              required
              placeholder="••••••••"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
            />
          </div>

          {err && (
            <div className="err" style={{ padding: '8px 12px', background: '#e5675a1a', borderRadius: 8 }}>
              {err}
            </div>
          )}

          <div className="actions" style={{ marginTop: 14 }}>
            <button
              className="btn btn-gold"
              type="submit"
              disabled={loading}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              {loading ?'جاري الحفظ...' : 'حفظ كلمة المرور ومتابعة التصفح'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={logout}
              style={{ width: '100%', justifyContent: 'center', fontSize: 13 }}
            >
              تسجيل الخروج
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
