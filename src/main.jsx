import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import './styles/responsive.css'
import 'leaflet/dist/leaflet.css'
import App from './App.jsx'

// إجبار حقول الأرقام على عرض الأرقام الإنجليزية (0-9) في جميع المتصفحات
if (typeof document !== 'undefined') {
  const applyLatinNumberInputs = (root = document) => {
    root.querySelectorAll?.('input[type="number"]').forEach((el) => {
      if (el.getAttribute('lang') !== 'en') el.setAttribute('lang', 'en')
    })
  }
  applyLatinNumberInputs()
  new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType === 1) {
          if (node.matches?.('input[type="number"]') && node.getAttribute('lang') !== 'en') {
            node.setAttribute('lang', 'en')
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
