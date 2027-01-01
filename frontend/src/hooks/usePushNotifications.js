import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from '../services/pushService.js'
import { errorText } from '../utils/studyPlanner.js'
import {
  getBrowserSubscription, hashEndpoint, pushBlocker, registerServiceWorker, setPushOwner, subscribeBrowser, usesKey,
} from '../utils/push.js'

const readPermission = () => ('Notification' in window ? window.Notification.permission : 'default')

/** Server settings, this browser's permission and subscription, and the student's other devices. */
async function readStatus() {
  const [config, devices] = await Promise.all([api.fetchPushConfig(), api.fetchSubscriptions()])
  let currentHash = ''
  const subscription = await getBrowserSubscription()
  if (subscription && config.enabled && usesKey(subscription, config.publicKey)) {
    currentHash = await hashEndpoint(subscription.endpoint)
  }
  const permission = readPermission()
  const subscribed = permission === 'granted' && devices.some((d) => d.endpointHash === currentHash)
  return { config, devices, currentHash, permission, subscribed }
}

export default function usePushNotifications(userId) {
  const [status, setStatus] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState('') // '' | 'enable' | 'disable' | 'test' | device id
  const [message, setMessage] = useState(null) // { variant, text }
  const latest = useRef(0)

  const refresh = useCallback(async () => {
    const request = ++latest.current
    try {
      const next = await readStatus()
      if (request !== latest.current) return
      setStatus(next)
      setLoadError('')
    } catch (error) {
      if (request === latest.current) setLoadError(errorText(error))
    }
  }, [])

  // Also on focus, because permission can be changed in the browser's settings at any time.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])

  const run = async (name, action, success) => {
    setBusy(name)
    setMessage(null)
    try {
      const text = (await action()) ?? success
      if (text) setMessage({ variant: 'success', text })
    } catch (error) {
      setMessage({ variant: 'error', text: errorText(error) })
    }
    await refresh()
    setBusy('')
  }

  const enable = () => run('enable', async () => {
    // Must be the first await: some browsers only show the prompt directly after a click.
    const permission = await window.Notification.requestPermission()
    if (permission !== 'granted') {
      throw new Error(permission === 'denied'
        ? 'Notifications are blocked. Allow them for this site in your browser settings, then try again.'
        : 'Permission was not given, so browser notifications stay off.')
    }
    const registration = await registerServiceWorker()
    // Always start from a fresh subscription: an old one may have expired or belong to another key or account.
    const old = await registration.pushManager.getSubscription()
    if (old) {
      await api.removeSubscription(old.endpoint).catch(() => {})
      await old.unsubscribe()
    }
    const subscription = await subscribeBrowser(registration, status.config.publicKey)
    try {
      await api.saveSubscription(subscription)
    } catch (error) {
      await subscription.unsubscribe()
      throw error
    }
    setPushOwner(userId)
  }, 'Browser notifications are on for this device.')

  const disable = () => run('disable', async () => {
    const subscription = await getBrowserSubscription()
    if (subscription) {
      await api.removeSubscription(subscription.endpoint)
      await subscription.unsubscribe()
    }
    setPushOwner(null)
  }, 'Browser notifications are off for this device.')

  return {
    blocker: pushBlocker(),
    status,
    loadError,
    busy,
    message,
    retry: refresh,
    enable,
    disable,
    sendTest: () => run('test', async () => { await api.sendTestPush() }, 'Test notification sent. It should appear shortly.'),
    removeDevice: (id) => run(id, async () => { await api.removeDevice(id) }, 'Device removed.'),
  }
}
