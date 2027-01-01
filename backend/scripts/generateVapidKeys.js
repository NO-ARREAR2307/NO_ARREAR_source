'use strict';

// Prints a new VAPID key pair for Web Push: npm run vapid:generate
// Put the values in .env (or your host's environment settings). Never commit the private key.
// Changing the keys later means every student has to turn browser notifications on again.

const webpush = require('web-push');

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
process.stdout.write(`VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}\n`);
