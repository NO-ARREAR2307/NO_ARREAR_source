import { Bell } from 'lucide-react'
import { Link } from 'react-router-dom'
import useNotifications from '../../hooks/useNotifications.js'

/** Navbar bell with the unread count; opens the dashboard notification panel. */
function NotificationBell() {
  const notifications = useNotifications()
  if (!notifications) return null
  const count = notifications.unreadCount

  return (
    <Link to="/dashboard#notifications" className="icon-btn notification-bell" aria-label={`Notifications, ${count} unread`} title="Notifications">
      <Bell size={20} aria-hidden="true" />
      {count > 0 && <span className="notification-bell__count" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
    </Link>
  )
}

export default NotificationBell
