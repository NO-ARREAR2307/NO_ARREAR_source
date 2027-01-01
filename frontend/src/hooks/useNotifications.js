import { useContext } from 'react'
import { NotificationContext } from '../context/NotificationContext.js'

/** Null for users without notifications (admins). */
export default function useNotifications() {
  return useContext(NotificationContext)
}
