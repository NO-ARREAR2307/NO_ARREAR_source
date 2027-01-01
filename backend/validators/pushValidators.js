'use strict';

const crypto = require('crypto');
const ApiError = require('../utils/ApiError');

// The server sends requests to the endpoint a client registers, so only the browser vendors' push services are
// accepted. This stops the API from being used to reach other hosts.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Android, Samsung Internet, Opera, Brave
  /^android\.googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/, // Firefox
  /(^|\.)push\.apple\.com$/, // Safari (macOS and iOS)
  /(^|\.)notify\.windows\.com$/, // Edge
];
const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

const fail = (field, message) => {
  throw ApiError.badRequest('Validation failed', [{ field, message }]);
};

const readEndpoint = (value) => {
  let url = null;
  if (typeof value === 'string' && value.length <= 2000) {
    try {
      url = new URL(value);
    } catch (err) {
      url = null;
    }
  }
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port
    || !PUSH_HOSTS.some((host) => host.test(url.hostname))) {
    fail('endpoint', 'endpoint must be the address of a supported browser push service');
  }
  return value;
};

const decode = (value, length) => {
  if (typeof value !== 'string' || value.length > 200 || !BASE64URL.test(value)) return null;
  const bytes = Buffer.from(value, 'base64url');
  return bytes.length === length ? bytes : null;
};

const isPublicKey = (bytes) => {
  if (!bytes || bytes[0] !== 4) return false;
  try {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();
    ecdh.computeSecret(bytes); // throws when the point is not on the curve
    return true;
  } catch (err) {
    return false;
  }
};

/** Body of POST /api/push/subscriptions: { subscription: PushSubscription#toJSON() }. */
const validateSubscriptionBody = (body) => {
  const subscription = body && body.subscription;
  if (!subscription || typeof subscription !== 'object') fail('subscription', 'subscription is required');
  const endpoint = readEndpoint(subscription.endpoint);
  const { p256dh, auth } = subscription.keys || {};
  if (!isPublicKey(decode(p256dh, 65))) fail('keys.p256dh', 'p256dh is not a valid subscription key');
  if (!decode(auth, 16)) fail('keys.auth', 'auth is not a valid subscription secret');
  return { endpoint, keys: { p256dh, auth } };
};

/** Body of DELETE /api/push/subscriptions: { endpoint }. */
const validateEndpointBody = (body) => readEndpoint(body && body.endpoint);

module.exports = { validateSubscriptionBody, validateEndpointBody };
