'use strict';

const net = require('net');

// Render puts Cloudflare and its own proxies in front of the app, so the number of X-Forwarded-For hops is not a
// reliable way to find the visitor. Cloudflare sets CF-Connecting-IP itself, replacing anything the client sent.
// Only used on Render: elsewhere a client could send this header and choose its own rate-limit bucket.
const clientIpFromCloudflare = (req, res, next) => {
  const ip = req.headers['cf-connecting-ip'];
  if (typeof ip === 'string' && net.isIP(ip)) {
    Object.defineProperty(req, 'ip', { value: ip, configurable: true, enumerable: true });
  }
  next();
};

module.exports = { clientIpFromCloudflare };
