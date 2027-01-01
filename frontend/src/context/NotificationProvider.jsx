import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import * as api from '../services/notificationService.js'
import { errorText } from '../utils/studyPlanner.js'
import { NotificationContext } from './NotificationContext.js'

const PAGE_SIZE = 20
const MAX_ITEMS = 100
const REFRESH_MS = 2 * 60 * 1000

const initialState = { items: [], total: 0, unreadCount: 0, loading: true, error: '', warning: '' }

/**
 * Notification data shared by the navbar bell and the dashboard panel. It is refreshed on page changes, when the
 * window regains focus or a push arrives, and every two minutes while visible (scheduler reminders).
 */
function NotificationProvider({ children }) {
  const { pathname } = useLocation()
  const [state, setState] = useState(initialState)
  const [busyId, setBusyId] = useState('') // notification id, or 'all'
  const [actionError, setActionError] = useState('')
  const limit = useRef(PAGE_SIZE)
  const latest = useRef(0) // only the newest request may update the list

  const load = useCallback(async ({ sync = true } = {}) => {
    const request = ++latest.current
    let warning = ''
    if (sync) {
      // Saved notifications are still shown when the reminder update fails.
      await api.syncNotifications().catch(() => { warning = 'Reminders could not be updated. Showing saved notifications.' })
    }
    try {
      const data = await api.fetchNotifications(limit.current)
      if (request === latest.current) setState({ ...data, loading: false, error: '', warning })
    } catch (error) {
      if (request === latest.current) setState((s) => ({ ...s, loading: false, error: errorText(error) }))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load, pathname])

  useEffect(() => {
    const onFocus = () => load()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [load])

  // For students without browser push: show what the scheduler has added while the page stays open.
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === 'visible' && load({ sync: false }), REFRESH_MS)
    return () => clearInterval(timer)
  }, [load])

  // The service worker says when a push arrived while the app is open.
  useEffect(() => {
    const worker = navigator.serviceWorker
    if (!worker) return undefined
    const onMessage = ({ data }) => data?.type === 'noarrear:push' && load({ sync: false })
    worker.addEventListener('message', onMessage)
    return () => worker.removeEventListener('message', onMessage)
  }, [load])

  const run = async (id, action) => {
    setBusyId(id)
    setActionError('')
    try {
      await action()
    } catch (error) {
      setActionError(errorText(error))
    }
    await load({ sync: false })
    setBusyId('')
  }

  const value = {
    ...state,
    busyId,
    refresh: load,
    actionError,
    hasMore: state.items.length < state.total && state.items.length < MAX_ITEMS,
    retry: () => {
      setState((s) => ({ ...s, loading: true, error: '' }))
      load()
    },
    loadMore: () => {
      limit.current = Math.min(limit.current + PAGE_SIZE, MAX_ITEMS)
      load({ sync: false })
    },
    markRead: (id) => run(id, () => api.markNotificationRead(id)),
    markAllRead: () => run('all', api.markAllNotificationsRead),
    remove: (id) => run(id, () => api.deleteNotification(id)),
  }

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
}

export default NotificationProvider
