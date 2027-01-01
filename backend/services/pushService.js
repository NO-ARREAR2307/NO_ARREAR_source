'use strict';

const crypto = require('crypto');
const webpush = require('web-push');
const PushSubscription = require('../models/PushSubscription');
const Notification = require('../models/Notification');
const StudySession = require('../models/StudySession');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { config } = require('../config/env');

// Phase 5: Web Push delivery of the dashboard notifications. Endpoints and keys are never logged.

const MAX_DEVICES = 10;
const MAX_FAILURES = 5;
const MAX_SEPARATE_MESSAGES = 3; // more new notifications than this are sent as one summary
const SEND_OPTIONS = { TTL: 12 * 60 * 60, urgency: 'normal', timeout: 10000 };
const PANEL_URL = '/dashboard#notifications';

const isConfigured = () => Boolean(config.push.publicKey && config.push.privateKey);
const hashEndpoint = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('hex');

const requireConfigured = () => {
  if (!isConfigured()) throw new ApiError(503, 'Browser notifications are not available on this server yet.');
};

const serialize = (s) => ({
  _id: s._id,
  endpointHash: s.endpointHash,
  device: s.device,
  createdAt: s.createdAt,
  lastSuccessAt: s.lastSuccessAt,
});

/** A short label such as "Chrome on Android", so a student can tell their devices apart. */
const deviceName = (userAgent = '') => {
  const find = (list) => (list.find(([pattern]) => pattern.test(userAgent)) || [])[1];
  const browser = find([
    [/Edg/, 'Edge'], [/OPR|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'],
    [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari'],
  ]) || 'Browser';
  const system = find([
    [/Android/, 'Android'], [/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Windows/, 'Windows'],
    [/Mac OS X/, 'macOS'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux'],
  ]);
  return system ? `${browser} on ${system}` : browser;
};

const listSubscriptions = async (studentId) =>
  (await PushSubscription.find({ student: studentId }).sort({ updatedAt: -1 }).lean()).map(serialize);

/**
 * Registers this browser once. A browser that was registered by another account (shared computer) moves to the
 * signed-in student only when the request proves it holds that subscription's keys.
 */
const saveSubscription = async (studentId, { endpoint, keys }, userAgent, retried = false) => {
  requireConfigured();
  const endpointHash = hashEndpoint(endpoint);
  const existing = await PushSubscription.findOne({ endpointHash }).select('+keys');
  if (existing && String(existing.student) !== String(studentId)
    && (existing.keys.p256dh !== keys.p256dh || existing.keys.auth !== keys.auth)) {
    throw ApiError.conflict('This subscription cannot be registered. Turn notifications off and on again.');
  }

  let saved;
  try {
    saved = await PushSubscription.findOneAndUpdate(
      // Matching the owner seen above: a concurrent change makes the upsert hit the unique index and retry.
      { endpointHash, student: existing ? existing.student : studentId },
      { $set: { student: studentId, endpoint, keys, device: deviceName(userAgent), failureCount: 0 } },
      { upsert: true, returnDocument: 'after' }
    );
  } catch (err) {
    if (err.code === 11000 && !retried) return saveSubscription(studentId, { endpoint, keys }, userAgent, true);
    throw err;
  }

  // Keep only the most recently used devices.
  const extra = await PushSubscription.find({ student: studentId }).sort({ updatedAt: -1 }).skip(MAX_DEVICES).select('_id').lean();
  if (extra.length) await PushSubscription.deleteMany({ student: studentId, _id: { $in: extra.map((s) => s._id) } });
  return serialize(saved);
};

/** Removing an endpoint that is already gone succeeds, so turning notifications off can be repeated. */
const removeByEndpoint = async (studentId, endpoint) => {
  await PushSubscription.deleteOne({ student: studentId, endpointHash: hashEndpoint(endpoint) });
};

const removeById = async (studentId, id) => {
  const deleted = await PushSubscription.findOneAndDelete({ _id: id, student: studentId });
  if (!deleted) throw ApiError.notFound('Subscription not found');
};

/** Sends one message to one device. Returns 'sent', 'removed' or 'failed'; never throws for a delivery problem. */
const deliver = async (subscription, message) => {
  const own = { _id: subscription._id, student: subscription.student };
  try {
    await webpush.sendNotification(
      { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } },
      JSON.stringify(message),
      {
        ...SEND_OPTIONS,
        vapidDetails: { subject: config.push.subject, publicKey: config.push.publicKey, privateKey: config.push.privateKey },
      }
    );
    await PushSubscription.updateOne(own, { $set: { failureCount: 0, lastSuccessAt: new Date() } });
    return 'sent';
  } catch (err) {
    const status = err.statusCode;
    logger.warn(`Push delivery failed (${status ? `status ${status}` : err.code || 'network error'}).`);
    // 404 and 410: the browser dropped the subscription, so it can never work again.
    if (status === 404 || status === 410) {
      await PushSubscription.deleteOne(own);
      return 'removed';
    }
    // Other rejections are removed only when they keep happening. Outages and rate limits are not counted.
    if (status >= 400 && status < 500 && status !== 429) {
      const updated = await PushSubscription.findOneAndUpdate(own, { $inc: { failureCount: 1 } }, { returnDocument: 'after' });
      if (updated && updated.failureCount >= MAX_FAILURES) {
        await PushSubscription.deleteOne(own);
        return 'removed';
      }
    }
    return 'failed';
  }
};

/** Sends the messages to every device of the student. */
const sendToStudent = async (studentId, messages) => {
  const result = { sent: 0, failed: 0, removed: 0 };
  if (!isConfigured() || !messages.length) return result;
  const subscriptions = await PushSubscription.find({ student: studentId }).select('+endpoint +keys').lean();
  await Promise.all(subscriptions.map(async (subscription) => {
    for (const message of messages) {
      const outcome = await deliver(subscription, message);
      result[outcome] += 1;
      if (outcome === 'removed') break;
    }
  }));
  return result;
};

const RETRY_MS = 5 * 60 * 1000;
const MAX_PUSH_ATTEMPTS = 3;
const MAX_PUSH_AGE_MS = 60 * 60 * 1000; // an older reminder is no longer worth interrupting for
const PUSH_BATCH = 200;

const finishPush = (ids) =>
  (ids.length ? Notification.updateMany({ _id: { $in: ids } }, { $set: { pushAt: null } }) : null);

/**
 * Takes the due notifications. Moving pushAt forward in one atomic step means only one process sends each, and
 * a process that dies half way leaves it to be retried.
 */
const claimDue = async (filter) => {
  const due = () => ({ $lte: new Date() });
  const candidates = await Notification.find({ ...filter, pushAt: due() })
    .sort({ pushAt: 1 }).limit(PUSH_BATCH).select('_id').lean();
  const claimed = await Promise.all(candidates.map(({ _id }) => Notification.findOneAndUpdate(
    { _id, pushAt: due() },
    { $set: { pushAt: new Date(Date.now() + RETRY_MS) }, $inc: { pushAttempts: 1 } },
    { returnDocument: 'after' }
  ).lean()));
  return claimed.filter(Boolean);
};

const sendForStudent = async (studentId, notifications) => {
  const messages = notifications.length > MAX_SEPARATE_MESSAGES
    ? [{
      title: 'NO_ARREAR',
      body: `You have ${notifications.length} new study notifications.`,
      tag: 'noarrear-summary',
      url: PANEL_URL,
    }]
    : notifications.map((n) => ({ title: n.title, body: n.message, tag: n.eventKey, url: PANEL_URL }));
  const result = await sendToStudent(studentId, messages);
  // Retry only when nothing got through; otherwise devices that did receive it would get it again.
  const retry = !result.sent && result.failed > 0;
  await finishPush(notifications.filter((n) => !retry || n.pushAttempts >= MAX_PUSH_ATTEMPTS).map((n) => n._id));
};

/**
 * Sends the browser push of dashboard notifications that are due (new ones and retries). Never rejects: the
 * dashboard already has them.
 */
const deliverDue = async (filter = {}) => {
  try {
    const claimed = await claimDue(filter);
    if (!claimed.length) return;

    // Nothing is sent for a reminder that was read, deleted or outdated, or whose session is done or gone.
    const sessionIds = claimed.map((n) => n.session).filter(Boolean);
    const open = new Set(sessionIds.length
      ? (await StudySession.find({ _id: { $in: sessionIds }, status: 'pending' }).select('_id').lean()).map((s) => String(s._id))
      : []);
    const oldest = Date.now() - MAX_PUSH_AGE_MS;
    const wanted = (n) => !n.read && !n.resolved && !n.dismissedAt && n.createdAt.getTime() >= oldest
      && (!n.session || open.has(String(n.session)));
    await finishPush(claimed.filter((n) => !wanted(n)).map((n) => n._id));

    const byStudent = new Map();
    claimed.filter(wanted).forEach((n) => {
      const key = String(n.student);
      if (!byStudent.has(key)) byStudent.set(key, []);
      byStudent.get(key).push(n);
    });
    for (const list of byStudent.values()) {
      try {
        await sendForStudent(list[0].student, list);
      } catch (err) {
        logger.error(`Push delivery will be retried: ${err.message}`);
      }
    }
  } catch (err) {
    logger.error(`Push delivery could not run: ${err.message}`);
  }
};

const sendTest = async (studentId) => {
  requireConfigured();
  const result = await sendToStudent(studentId, [{
    title: 'NO_ARREAR notifications are on',
    body: 'Study reminders will appear like this.',
    tag: 'noarrear-test',
    url: PANEL_URL,
  }]);
  if (!result.sent) {
    throw new ApiError(502, result.removed
      ? 'Your subscription had expired and was removed. Turn notifications on again.'
      : 'The test notification could not be delivered. Turn notifications off and on, then try again.');
  }
  return result;
};

module.exports = {
  isConfigured, listSubscriptions, saveSubscription, removeByEndpoint, removeById,
  sendToStudent, deliverDue, sendTest,
};
