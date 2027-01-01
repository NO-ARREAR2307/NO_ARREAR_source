import { BellOff, BellRing, Trash2 } from 'lucide-react'
import useAuth from '../../hooks/useAuth.js'
import usePushNotifications from '../../hooks/usePushNotifications.js'
import { Alert, Button, Card, SkeletonText, StatusMessage } from '../ui'

const BLOCKERS = {
  insecure: 'Browser notifications need a secure (HTTPS) connection.',
  'ios-install': 'On iPhone or iPad, add NO_ARREAR to your Home Screen (Share, then Add to Home Screen), open it from there and turn notifications on.',
  unsupported: 'This browser does not support push notifications. Your dashboard notifications still work.',
}
const PERMISSIONS = { granted: 'Allowed', denied: 'Blocked', default: 'Not asked yet' }

const formatDay = (value) => new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** Turns Web Push on or off for this browser and lists the student's subscribed devices. */
function PushSettings() {
  const { user } = useAuth()
  const push = usePushNotifications(user?._id || user?.id || '')
  const { blocker, status, loadError, busy, message } = push

  let content
  if (!status) {
    content = loadError
      ? <StatusMessage state="error" title="Couldn’t check browser notifications" text={loadError} onRetry={push.retry} />
      : <div role="status" aria-label="Checking browser notifications"><SkeletonText lines={3} /></div>
  } else {
    const { config, devices, currentHash, permission, subscribed } = status
    const others = devices.filter((d) => !subscribed || d.endpointHash !== currentHash)
    content = (
      <>
        <dl className="push-status">
          <div>
            <dt>Permission</dt>
            <dd className={`push-badge ${!blocker && permission === 'granted' ? 'is-on' : ''} ${permission === 'denied' ? 'is-blocked' : ''}`}>
              {blocker ? 'Not available' : PERMISSIONS[permission]}
            </dd>
          </div>
          <div>
            <dt>This device</dt>
            <dd className={`push-badge ${subscribed ? 'is-on' : ''}`}>{subscribed ? 'Subscribed' : 'Not subscribed'}</dd>
          </div>
        </dl>

        {blocker && <Alert variant="info">{BLOCKERS[blocker]}</Alert>}
        {!blocker && !config.enabled && <Alert variant="info">Browser notifications are not available on this server yet.</Alert>}
        {!blocker && permission === 'denied' && (
          <Alert variant="info">Notifications are blocked. Allow them for this site in your browser settings, then return to this page.</Alert>
        )}
        {message && <Alert variant={message.variant}>{message.text}</Alert>}
        {loadError && <Alert>{loadError}</Alert>}

        {!blocker && config.enabled && (
          <div className="stack-row">
            {subscribed ? (
              <>
                <Button size="sm" variant="outline" loading={busy === 'disable'} disabled={Boolean(busy)} onClick={push.disable}>
                  <BellOff size={16} aria-hidden="true" /> Turn off
                </Button>
                <Button size="sm" variant="ghost" loading={busy === 'test'} disabled={Boolean(busy)} onClick={push.sendTest}>
                  Send test notification
                </Button>
              </>
            ) : (
              <Button size="sm" loading={busy === 'enable'} disabled={Boolean(busy) || permission === 'denied'} onClick={push.enable}>
                <BellRing size={16} aria-hidden="true" /> Turn on notifications
              </Button>
            )}
          </div>
        )}

        {others.length > 0 && (
          <div className="push-devices">
            <p className="push-devices__title">{subscribed ? 'Other subscribed devices' : 'Subscribed devices'}</p>
            <ul>
              {others.map((d) => (
                <li key={d._id}>
                  <span>{d.device}, added {formatDay(d.createdAt)}</span>
                  <button type="button" className="icon-btn" title="Remove device" aria-label={`Remove ${d.device}`} disabled={Boolean(busy)} onClick={() => push.removeDevice(d._id)}>
                    <Trash2 size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </>
    )
  }

  return (
    <Card className="glass push-settings" title="Browser notifications" subtitle="Get your study notifications on this device, even when this tab is in the background.">
      {content}
    </Card>
  )
}

export default PushSettings
