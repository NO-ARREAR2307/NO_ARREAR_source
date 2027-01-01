'use strict';

const mongoose = require('mongoose');

// Phase 5: one browser/device that receives Web Push messages for a student (collection "pushsubscriptions").
// The endpoint and keys are capabilities to message that browser: they are not loaded unless asked for and are
// never returned by the API. endpointHash identifies the device and prevents duplicates.

const pushSubscriptionSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    endpoint: { type: String, required: true, maxlength: 2000, select: false },
    endpointHash: { type: String, required: true },
    keys: {
      type: new mongoose.Schema({ p256dh: { type: String, required: true }, auth: { type: String, required: true } }, { _id: false }),
      required: true,
      select: false,
    },
    device: { type: String, maxlength: 80, default: 'Browser' },
    failureCount: { type: Number, default: 0 },
    lastSuccessAt: { type: Date, default: null },
  },
  { timestamps: true }
);

pushSubscriptionSchema.index({ endpointHash: 1 }, { unique: true });
pushSubscriptionSchema.index({ student: 1, updatedAt: -1 });

module.exports = mongoose.model('PushSubscription', pushSubscriptionSchema);
