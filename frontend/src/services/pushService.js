import { getPushOwner, getBrowserSubscription, setPushOwner } from '../utils/push.js'
import { del, get, post } from './api.js'
import { getToken } from './authStorage.js'

// Browser push subscriptions: the backend routes mounted at /api/push (students only).

const BASE = '/push'

export const fetchPushConfig = async () => (await get(`${BASE}/config`)).data
export const fetchSubscriptions = async () => (await get(`${BASE}/subscriptions`)).data ?? []
export const saveSubscription = async (subscription) =>
  (await post(`${BASE}/subscriptions`, { subscription: subscription.toJSON() })).data
export const removeSubscription = (endpoint, config) => del(`${BASE}/subscriptions`, { ...config, data: { endpoint } })
export const removeDevice = (id) => del(`${BASE}/subscriptions/${encodeURIComponent(id)}`)
export const sendTestPush = () => post(`${BASE}/test`)

/**
 * Stops push in this browser, on logout. The token is read before the first await, because the session is cleared
 * straight after this is called. Failures are ignored: the server drops dead subscriptions when it next sends.
 */
export async function releasePush() {
  const token = getToken()
  try {
    const subscription = await getBrowserSubscription()
    setPushOwner(null)
    if (!subscription) return
    const { endpoint } = subscription
    await subscription.unsubscribe()
    if (token) await removeSubscription(endpoint, { headers: { Authorization: `Bearer ${token}` } })
  } catch {
    // Nothing the student can do here.
  }
}

/** On a shared computer, another account's subscription must not stay active after someone else signs in. */
export async function releaseForeignPush(userId) {
  const owner = getPushOwner()
  if (!owner || !userId || owner === userId) return
  try {
    const subscription = await getBrowserSubscription()
    await subscription?.unsubscribe()
    setPushOwner(null)
  } catch {
    // Tried again on the next sign-in.
  }
}
