/* ---------------- كرت الإشعار المنزلق التفاعلي الفاخر أعلى الشاشة ---------------- */
export function InAppPushNotificationToast({ notif, onClose, onClick }) {
  if (!notif) return null
  return (
    <aside
      className="in-app-push-banner"
      onClick={() => {
        if (onClick) onClick(notif)
        onClose()
      }}
      role="alert"
    >
      <div className="in-app-push-icon">
        <img src="/icon-192.png" alt="كفاف" />
      </div>
      <div className="in-app-push-content">
        <div className="in-app-push-top">
          <strong>{notif.title}</strong>
          <span>الآن</span>
        </div>
        <p className="in-app-push-desc">{notif.body}</p>
      </div>
      <button
        type="button"
        className="in-app-push-close"
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
        aria-label="إغلاق"
      >
        ×
      </button>
    </aside>
  )
}
