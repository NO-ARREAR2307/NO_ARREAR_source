'use strict';

const mongoose = require('mongoose');

// Phase 4: dashboard notifications of a student (collection "notifications").
// One document per event: the unique { student, eventKey } index is what prevents duplicates.

const NOTIFICATION_TYPES = Object.freeze([
  'upcoming_session',
  'revision_reminder',
  'pending_session',
  'missed_session',
  'motivation',
]);

const notificationSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true, enum: NOTIFICATION_TYPES },
    title: { type: String, required: true, maxlength: 150 },
    message: { type: String, required: true, maxlength: 500 },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'StudyPlan', default: null },
    session: { type: mongoose.Schema.Types.ObjectId, ref: 'StudySession', default: null },
    eventKey: { type: String, required: true },
    read: { type: Boolean, default: false },
    // No longer applies (session completed, moved, ...). Hidden, and shown again if it applies once more.
    resolved: { type: Boolean, default: false },
    // Deleted by the student. The document is kept so the same event is never created again.
    dismissedAt: { type: Date, default: null },
    // Phase 6: browser push still to be sent at this time (null = nothing to send), and attempts so far.
    pushAt: { type: Date, default: null },
    pushAttempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);

notificationSchema.index({ student: 1, eventKey: 1 }, { unique: true });
notificationSchema.index({ student: 1, dismissedAt: 1, resolved: 1, createdAt: -1 });
notificationSchema.index({ pushAt: 1 });

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
