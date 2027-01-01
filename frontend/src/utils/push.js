// Browser side of Web Push. Permission is only requested from PushSettings, after a click.

const OWNER_KEY = 'noarrear:pushOwner' // which account enabled push in this browser

export const isPushSupported = () =>
  window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** Why push cannot be used here: '' (it can), 'insecure', 'ios-install' or 'unsupported'. */
export function pushBlocker() {
  if (isPushSupported()) return ''
  if (!window.isSecureContext) return 'insecure'
  // iPhone and iPad only offer push to web apps added to the Home Screen (iOS 16.4+).
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1)
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
  return ios && !installed ? 'ios-install' : 'unsupported'
}

export async function registerServiceWorker() {
  await navigator.serviceWorker.register('/sw.js')
  return navigator.serviceWorker.ready
}

export async function getBrowserSubscription() {
  if (!isPushSupported()) return null
  const registration = await navigator.serviceWorker.getRegistration('/')
  return registration ? registration.pushManager.getSubscription() : null
}

const keyBytes = (base64url) => {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), (c) => c.charCodeAt(0))
}

/** False when the server's VAPID key has changed since this subscription was made. */
export function usesKey(subscription, publicKey) {
  const current = subscription.options?.applicationServerKey
  if (!current) return true
  const expected = keyBytes(publicKey)
  const actual = new Uint8Array(current)
  return actual.length === expected.length && actual.every((byte, i) => byte === expected[i])
}

export const subscribeBrowser = (registration, publicKey) =>
  registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })

/** Matches the endpointHash the server returns, so this browser can be found in the student's device list. */
export async function hashEndpoint(endpoint) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function setPushOwner(userId) {
  try {
    if (userId) localStorage.setItem(OWNER_KEY, userId)
    else localStorage.removeItem(OWNER_KEY)
  } catch {
    // Storage is blocked: only the shared-computer cleanup on the next sign-in is lost.
  }
}

export function getPushOwner() {
  try {
    return localStorage.getItem(OWNER_KEY)
  } catch {
    return null
  }
}
