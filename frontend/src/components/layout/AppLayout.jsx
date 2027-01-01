import { Suspense } from 'react'
import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import PageLoader from '../ui/PageLoader.jsx'
import NotificationProvider from '../../context/NotificationProvider.jsx'
import useAuth from '../../hooks/useAuth.js'
import { releaseForeignPush } from '../../services/pushService.js'
import { isAdmin } from '../../utils/roles.js'
import Navbar from './Navbar.jsx'
import Sidebar from './Sidebar.jsx'

function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { pathname } = useLocation()
  const { user } = useAuth()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  const userId = user?._id || user?.id
  useEffect(() => {
    releaseForeignPush(userId)
  }, [userId])

  const shell = (
    <div className="app-shell">
      <Navbar onMenuClick={() => setSidebarOpen(true)} />
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="app-main">
        <div className="container">
          <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
        </div>
      </main>
    </div>
  )

  if (isAdmin(user)) return shell
  return <NotificationProvider key={userId}>{shell}</NotificationProvider>
}

export default AppLayout
