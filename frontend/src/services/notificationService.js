import { del, get, patch, post } from './api.js'

// Dashboard notifications: the backend routes mounted at /api/notifications (students only).

const BASE = '/notifications'
const itemUrl = (id) => `${BASE}/${encodeURIComponent(id)}`

/** Brings session reminders up to date and tells the server the student's time zone, which the scheduler uses. */
export const syncNotifications = () =>
  post(`${BASE}/sync`, {
    tzOffset: new Date().getTimezoneOffset(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  })

export async function fetchNotifications(limit) {
  const { data = [], meta = {} } = await get(BASE, { params: { page: 1, limit } })
  return { items: data, total: meta.total ?? data.length, unreadCount: meta.unreadCount ?? 0 }
}

export const markNotificationRead = (id) => patch(`${itemUrl(id)}/read`)
export const markAllNotificationsRead = () => patch(`${BASE}/read-all`)
export const deleteNotification = (id) => del(itemUrl(id))
