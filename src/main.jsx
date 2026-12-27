import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import './styles/responsive.css'
import './styles/sunlitTheme.css'
import 'leaflet/dist/leaflet.css'
import App from './App.jsx'

// إجبار حقول الأرقام على عرض الأرقام الإنجليزية (0-9) في جميع المتصفحات
// نستخدم en-US مع إعادة تحديث القيمة الداخلية لإجبار محرك Blink (Chrome/Edge) على إلغاء الأرقام العربية الهندية (٠-٩)
if (typeof document !== 'undefined') {
  const enforceLatinInput = (el) => {
    if (!el || el.tagName !== 'INPUT' || el.type !== 'number') return
    const needsLang = el.getAttribute('lang') !== 'en-US'
    const needsDir = el.getAttribute('dir') !== 'ltr'
    if (needsLang) el.setAttribute('lang', 'en-US')
    if (needsDir) el.setAttribute('dir', 'ltr')
    if (needsLang && el.value !== '' && document.activeElement !== el) {
      const currentVal = el.value
      el.value = ''
      el.value = currentVal
    }
  }

  const applyLatinNumberInputs = (root = document) => {
    root.querySelectorAll?.('input[type="number"]').forEach(enforceLatinInput)
  }

  applyLatinNumberInputs()
  new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType === 1) {
          if (node.matches?.('input[type="number"]')) {
            enforceLatinInput(node)
          } else {
            applyLatinNumberInputs(node)
          }
        }
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
