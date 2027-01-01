import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

/** A clicked push notification asks an open tab to show a page; the router keeps the app loaded. */
export default function useNotificationClicks() {
  const navigate = useNavigate()
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined
    const onMessage = ({ data }) => {
      if (data?.type === 'noarrear:open' && data.url?.startsWith('/')) navigate(data.url)
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [navigate])
}
