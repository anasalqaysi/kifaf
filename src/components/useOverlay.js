import { useEffect, useRef } from 'react'

const overlays = []
let previousOverflow = ''

export function useOverlay(onClose, enabled = true) {
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose }, [onClose])
  useEffect(() => {
    const root = ref.current
    if (!root || !enabled) return
    const previousFocus = document.activeElement
    if (overlays.length === 0) {
      previousOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    overlays.push(root)
    const focusable = () => [...root.querySelectorAll('button, a[href], input, select, textarea, [tabindex="0"]')]
      .filter((el) => !el.disabled && el.getClientRects().length > 0)
    const focusFrame = requestAnimationFrame(() => (focusable()[0] || root).focus({ preventScroll: true }))
    const handleKey = (event) => {
      if (overlays.at(-1) !== root) return
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current?.() }
      if (event.key !== 'Tab') return
      const targets = focusable()
      const first = targets[0]
      const last = targets.at(-1)
      if (!first) { event.preventDefault(); root.focus(); return }
      if (!root.contains(document.activeElement) || (event.shiftKey && document.activeElement === first)) {
        event.preventDefault(); (event.shiftKey ? last : first).focus()
      } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', handleKey)
    return () => {
      cancelAnimationFrame(focusFrame)
      document.removeEventListener('keydown', handleKey)
      overlays.splice(overlays.indexOf(root), 1)
      if (overlays.length === 0) document.body.style.overflow = previousOverflow
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
    }
  }, [enabled])
  return ref
}
