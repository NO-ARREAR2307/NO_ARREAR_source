import useNotificationClicks from './hooks/useNotificationClicks.js'
import AppRoutes from './routes/AppRoutes.jsx'

function App() {
  useNotificationClicks()
  return <AppRoutes />
}

export default App
