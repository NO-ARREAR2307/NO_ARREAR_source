'use strict';

const mongoose = require('mongoose');

// Study Planner Phase 1: one study session of a plan (collection "studysessions").
// Kept in its own collection so sessions can be filtered, paginated and updated one at a time.

const SESSION_TYPES = Object.freeze(['Learning', 'Practice', 'Revision']);
const SESSION_STATUSES = Object.freeze(['pending', 'completed']);

const studySessionSchema = new mongoose.Schema(
  {
    // Copied from the verified JWT so every query can be scoped to the owner without loading the plan.
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'StudyPlan', required: true },
    // _id of an entry in StudyPlan.subjects; the subject name is read from the plan on output.
    planSubject: { type: mongoose.Schema.Types.ObjectId, required: true },
    date: { type: Date, required: true },
    startTime: { type: String, required: true }, // "HH:mm", 24-hour
    endTime: { type: String, required: true },
    sessionType: { type: String, required: true, enum: SESSION_TYPES },
    status: { type: String, enum: SESSION_STATUSES, default: 'pending' },
    completedAt: { type: Date, default: null },
    // Phase 6: when the reminder scheduler has to look at this session next; null = nothing left to do.
    reminderAt: { type: Date, default: null },
  },
  { timestamps: true }
);

studySessionSchema.index({ student: 1, plan: 1, date: 1, startTime: 1 });
studySessionSchema.index({ reminderAt: 1 });
studySessionSchema.index({ student: 1, status: 1, date: 1 });

// A new, rescheduled or reopened session is due at once: the scheduler then works out its real reminder time.
const SCHEDULE_FIELDS = ['date', 'startTime', 'endTime', 'sessionType', 'status'];
studySessionSchema.pre('save', function scheduleReminder() {
  if (this.isNew || SCHEDULE_FIELDS.some((field) => this.isModified(field))) {
    this.reminderAt = this.status === 'pending' ? new Date() : null;
  }
});

module.exports = mongoose.model('StudySession', studySessionSchema);
module.exports.SESSION_TYPES = SESSION_TYPES;
module.exports.SESSION_STATUSES = SESSION_STATUSES;
