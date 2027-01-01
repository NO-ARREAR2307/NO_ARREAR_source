import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import PageLoader from './components/ui/PageLoader.jsx'
import AuthProvider from './context/AuthProvider.jsx'
import './styles/index.css'
import { isPushSupported, registerServiceWorker } from './utils/push.js'

// Web Push only; the app works the same if registration fails.
if (isPushSupported()) registerServiceWorker().catch(() => {})

// After a new deploy an open tab may ask for page files that no longer exist: reload once to get the new ones.
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(sessionStorage.getItem('noarrear:reloadedAt'))
    if (Date.now() - last < 60000) return
    sessionStorage.setItem('noarrear:reloadedAt', String(Date.now()))
  } catch {
    return // without storage a reload loop could not be prevented
  }
  event.preventDefault()
  window.location.reload()
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<PageLoader />}>
          <App />
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
