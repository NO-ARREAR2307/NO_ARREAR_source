import { AlarmClock, BookOpenCheck, CalendarClock, Check, CircleAlert, Trash2, Trophy } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import useNotifications from '../../hooks/useNotifications.js'
import { Alert, Button, Card, SkeletonText, StatusMessage } from '../ui'
import PushSettings from './PushSettings.jsx'

const ICONS = {
  upcoming_session: CalendarClock,
  revision_reminder: BookOpenCheck,
  pending_session: AlarmClock,
  missed_session: CircleAlert,
  motivation: Trophy,
}

const formatTime = (value) =>
  new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function NotificationItem({ item, busy, disabled, onRead, onDelete }) {
  const Icon = ICONS[item.type] ?? CalendarClock
  return (
    <li className={`notification notification--${item.type} ${item.read ? '' : 'is-unread'}`} aria-busy={busy}>
      <span className="notification__icon"><Icon size={18} aria-hidden="true" /></span>
      <div className="notification__body">
        <p className="notification__title">
          {item.title}
          {!item.read && <span className="notification__new">New</span>}
        </p>
        <p className="notification__message">{item.message}</p>
        <p className="notification__meta">
          <time dateTime={item.createdAt}>{formatTime(item.createdAt)}</time>
          {item.sessionId && <Link to="/study-planner">Open planner</Link>}
        </p>
      </div>
      <div className="notification__actions">
        {!item.read && (
          <button type="button" className="icon-btn" title="Mark as read" aria-label={`Mark as read: ${item.title}`} disabled={disabled} onClick={onRead}>
            <Check size={16} />
          </button>
        )}
        <button type="button" className="icon-btn" title="Delete" aria-label={`Delete: ${item.title}`} disabled={disabled} onClick={onDelete}>
          <Trash2 size={16} />
        </button>
      </div>
    </li>
  )
}

function NotificationPanel() {
  const notifications = useNotifications()
  const { hash, key } = useLocation()
  const anchor = useRef(null)

  // The bell links to #notifications. Waits a frame so it runs after the layout's scroll-to-top.
  useEffect(() => {
    if (hash !== '#notifications') return undefined
    const frame = requestAnimationFrame(() => anchor.current?.scrollIntoView({ behavior: 'smooth' }))
    return () => cancelAnimationFrame(frame)
  }, [hash, key])

  if (!notifications) return null
  const { items, unreadCount, loading, error, warning, actionError, busyId, hasMore } = notifications

  let content
  if (loading) {
    content = <div role="status" aria-label="Loading notifications"><SkeletonText lines={4} /></div>
  } else if (error && !items.length) {
    content = <StatusMessage state="error" title="Couldn’t load your notifications" text={error} onRetry={notifications.retry} />
  } else if (!items.length) {
    content = <StatusMessage state="empty" title="You’re all caught up" text="Study session reminders and achievements will appear here." />
  } else {
    content = (
      <>
        <ul className="notification-list">
          {items.map((item) => (
            <NotificationItem
              key={item._id}
              item={item}
              busy={busyId === item._id}
              disabled={Boolean(busyId)}
              onRead={() => notifications.markRead(item._id)}
              onDelete={() => notifications.remove(item._id)}
            />
          ))}
        </ul>
        {hasMore && <Button size="sm" variant="ghost" onClick={notifications.loadMore}>Show more</Button>}
      </>
    )
  }

  return (
    <div id="notifications" className="notification-panel section" ref={anchor}>
      <Card
        className="glass"
        title="Notifications"
        subtitle={loading || error ? undefined : `${unreadCount} unread`}
        actions={unreadCount > 0 && (
          <Button size="sm" variant="outline" loading={busyId === 'all'} disabled={Boolean(busyId)} onClick={notifications.markAllRead}>
            Mark all as read
          </Button>
        )}
      >
        <Alert>{actionError || (items.length ? error : '')}</Alert>
        <Alert variant="info">{warning}</Alert>
        {content}
      </Card>
      <PushSettings />
    </div>
  )
}

export default NotificationPanel
