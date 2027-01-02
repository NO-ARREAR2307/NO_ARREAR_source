'use strict';

const mongoose = require('mongoose');

// Study Planner emails (collection "emailnotifications"): one document per email that is due, sent or skipped.
// The unique { student, eventKey } index is what stops a restart or a second process sending it twice.

const EMAIL_TYPES = Object.freeze(['upcoming', 'missed', 'pending', 'summary']);
const KEEP_SECONDS = 90 * 24 * 60 * 60;

const emailNotificationSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true, enum: EMAIL_TYPES },
    eventKey: { type: String, required: true },
    session: { type: mongoose.Schema.Types.ObjectId, ref: 'StudySession', default: null },
    day: { type: String, default: null }, // the student's "YYYY-MM-DD", for the two daily emails
    // "sending" is set before Brevo is called, and such a document is never sent again on its own.
    status: { type: String, enum: ['queued', 'sending', 'sent', 'skipped', 'failed'], default: 'queued' },
    sendAt: { type: Date, default: null },
    attempts: { type: Number, default: 0 },
    sentAt: { type: Date, default: null },
    lastError: { type: String, default: null, maxlength: 100 },
  },
  { timestamps: true }
);

emailNotificationSchema.index({ student: 1, eventKey: 1 }, { unique: true });
emailNotificationSchema.index({ status: 1, sendAt: 1 });
emailNotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: KEEP_SECONDS });

module.exports = mongoose.model('EmailNotification', emailNotificationSchema);
