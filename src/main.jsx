import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import 'leaflet/dist/leaflet.css'
import App from './App.jsx'
import { registerServiceWorker } from './notifications.js'

// تسجيل ملف الخدمة في المتصفح لدعم الإشعارات في الخلفية وتطبيق الويب
registerServiceWorker()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
