'use strict';

const ApiError = require('../utils/ApiError');
const { isValidObjectId } = require('./commonValidators');
const { validatePlanBody, DAY_MS } = require('./studyPlanValidators');

// Input rules for POST /api/study-plans/generate (Phase 2). Two forms:
//   { planId, startDate?, durationDays? }                        an existing plan of the student
//   { name?, subjects, availability, startDate, durationDays }   same shapes as POST /api/study-plans
// Both accept preferredStartTime, sessionMinutes and breakMinutes.

const GENERATION_LIMITS = Object.freeze({
  maxDays: 90,
  maxSessions: 300,
  minSessionMinutes: 30,
  maxSessionMinutes: 90,
  defaultSessionMinutes: 50,
  minBreakMinutes: 5,
  maxBreakMinutes: 30,
  defaultBreakMinutes: 10,
});

const COMMON_FIELDS = ['startDate', 'durationDays', 'preferredStartTime', 'sessionMinutes', 'breakMinutes'];
const PLAN_ID_FIELDS = ['planId', ...COMMON_FIELDS];
const INLINE_FIELDS = ['name', 'subjects', 'availability', ...COMMON_FIELDS];

const invalid = (field, message) => ApiError.badRequest('Validation failed', [{ field, message }]);

const readInteger = (body, field, min, max, fallback) => {
  if (body[field] === undefined) return fallback;
  if (!Number.isInteger(body[field]) || body[field] < min || body[field] > max) {
    throw invalid(field, `${field} must be a whole number from ${min} to ${max}`);
  }
  return body[field];
};

const readDate = (value) => {
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
  if (!date || Number.isNaN(date.getTime()) || !date.toISOString().startsWith(value)) {
    throw invalid('startDate', 'startDate must be a valid date (YYYY-MM-DD)');
  }
  return date;
};

const validateGenerationBody = (body) => {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw ApiError.badRequest('Request body must be a JSON object');
  }
  const usesPlan = body.planId !== undefined;
  const allowed = usesPlan ? PLAN_ID_FIELDS : INLINE_FIELDS;
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key)).slice(0, 20);
  if (unknown.length) throw ApiError.badRequest('Validation failed', unknown.map((field) => ({ field, message: 'Unknown field' })));

  const L = GENERATION_LIMITS;
  const options = {
    sessionMinutes: readInteger(body, 'sessionMinutes', L.minSessionMinutes, L.maxSessionMinutes, L.defaultSessionMinutes),
    breakMinutes: readInteger(body, 'breakMinutes', L.minBreakMinutes, L.maxBreakMinutes, L.defaultBreakMinutes),
    preferredStartTime: null,
  };
  if (body.preferredStartTime !== undefined) {
    if (typeof body.preferredStartTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.preferredStartTime)) {
      throw invalid('preferredStartTime', 'preferredStartTime must be a 24-hour time (HH:mm)');
    }
    options.preferredStartTime = body.preferredStartTime;
  }
  const durationDays = readInteger(body, 'durationDays', 1, L.maxDays, null);
  const startDate = body.startDate === undefined ? null : readDate(body.startDate);

  if (usesPlan) {
    if (!isValidObjectId(body.planId)) throw invalid('planId', 'planId must be a valid MongoDB ObjectId');
    return { planId: body.planId.toLowerCase(), startDate, durationDays, options };
  }

  if (!startDate) throw invalid('startDate', 'startDate is required');
  if (!durationDays) throw invalid('durationDays', 'durationDays is required');
  // Subjects, exam dates and availability follow exactly the Phase 1 plan rules.
  const plan = validatePlanBody({
    name: body.name === undefined ? 'AI study plan' : body.name,
    subjects: body.subjects,
    availability: body.availability,
    startDate: body.startDate,
    endDate: new Date(startDate.getTime() + (durationDays - 1) * DAY_MS).toISOString().slice(0, 10),
  });
  if (plan.subjects.some((s) => s._id)) throw invalid('subjects', '_id can only be used with an existing plan (send planId)');
  return { planId: null, plan, options };
};

module.exports = { validateGenerationBody, GENERATION_LIMITS };
