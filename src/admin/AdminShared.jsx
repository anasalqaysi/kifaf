import { useId, cloneElement, Children, isValidElement } from 'react'
import { useOverlay } from '../components/useOverlay.js'

export const pill = (s) => <span className={`pill s-${s.split(' ')[0]}`}>{s}</span>
export const fmt = (t) => new Date(t).toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' })

export function Modal({ title, onClose, children }) {
  const dialogRef = useOverlay(onClose)
  const titleId = useId()
  return (
    <div className="modal admin-modal" onClick={onClose}>
      <div className="box" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <header className="dialog-heading"><h3 id={titleId}>{title}</h3><button type="button" className="dialog-close" onClick={onClose} aria-label="إغلاق النافذة">✕</button></header>
        {children}
      </div>
    </div>
  )
}
export const Switch = ({ on, onChange }) => <button type="button" className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} role="switch" aria-checked={on} aria-label="تفعيل الظهور" />
export function Field({ label, children }) {
  const id = useId()
  const connect = (child) => {
    if (!isValidElement(child)) return child
    if (['input', 'select', 'textarea'].includes(child.type)) return cloneElement(child, { id })
    return child.props.children ? cloneElement(child, {}, Children.map(child.props.children, connect)) : child
  }
  return <div className="field"><label htmlFor={id}>{label}</label>{Children.map(children, connect)}</div>
}

export function Head({ title, children }) {
  return <div className="atop"><h1>{title}</h1><div className="actions">{children}</div></div>
}
