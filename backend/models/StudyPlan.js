'use strict';

const mongoose = require('mongoose');

// Study Planner Phase 1: a student's study plan (collection "studyplans").
// Calendar dates (startDate, endDate, examDate) are stored as UTC midnight of the given YYYY-MM-DD.
// Field rules are enforced by validators/studyPlanValidators.js; the schema repeats the essential ones.

const DAYS = Object.freeze(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']);

// Keeps its own _id: study sessions point at it (StudySession.planSubject).
const planSubjectSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 150 },
  // Optional link to the academic catalogue; custom subjects have none.
  subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
  examDate: { type: Date, default: null },
});

const availabilitySchema = new mongoose.Schema(
  {
    day: { type: String, required: true, enum: DAYS },
    hours: { type: Number, required: true, min: 0.5, max: 16 },
  },
  { _id: false }
);

const studyPlanSchema = new mongoose.Schema(
  {
    // Always taken from the verified JWT (req.user), never from the request body.
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    subjects: { type: [planSubjectSchema], required: true },
    availability: { type: [availabilitySchema], required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
  },
  { timestamps: true }
);

studyPlanSchema.index({ student: 1, createdAt: -1 });

module.exports = mongoose.model('StudyPlan', studyPlanSchema);
module.exports.DAYS = DAYS;
