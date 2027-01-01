'use strict';

const ApiError = require('../utils/ApiError');
const { isValidObjectId } = require('./commonValidators');
const { DAYS } = require('../models/StudyPlan');
const { SESSION_TYPES, SESSION_STATUSES } = require('../models/StudySession');

// Input rules for /api/study-plans. Unknown fields (including `student`) are rejected.
// With { partial: true } (PUT) only the fields that are sent are validated, but at least one is required.

const LIMITS = Object.freeze({
  maxNameLength: 150,
  maxSubjects: 20,
  minHours: 0.5,
  maxHours: 16,
  maxPlanDays: 366,
  maxPlansPerStudent: 50,
  maxSessionsPerPlan: 500,
});

const DAY_MS = 24 * 60 * 60 * 1000;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const PLAN_FIELDS = ['name', 'subjects', 'availability', 'startDate', 'endDate'];
const SESSION_FIELDS = ['subjectId', 'date', 'startTime', 'endTime', 'sessionType'];

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const unknownFields = (object, allowed, prefix, details) => {
  Object.keys(object).slice(0, 20).forEach((key) => {
    if (!allowed.includes(key)) details.push({ field: `${prefix}${key}`, message: 'Unknown field' });
  });
};

const fail = (details) => {
  if (details.length > 0) throw ApiError.badRequest('Validation failed', details.slice(0, 50));
};

/** "YYYY-MM-DD" -> Date (UTC midnight), or null when it is not a real calendar date. */
const parseDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  // Rejects values such as 2027-02-30, which Date would silently roll over.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? date : null;
};

const readDate = (value, field, details) => {
  const date = parseDate(value);
  if (!date) details.push({ field, message: `${field} must be a valid date (YYYY-MM-DD)` });
  return date;
};

const readName = (value, field, details) => {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!name || name.length > LIMITS.maxNameLength) {
    details.push({ field, message: `${field} must be text of 1 to ${LIMITS.maxNameLength} characters` });
  }
  return name;
};

const readSubjects = (list, details) => {
  if (!Array.isArray(list) || list.length < 1 || list.length > LIMITS.maxSubjects) {
    details.push({ field: 'subjects', message: `subjects must be an array of 1 to ${LIMITS.maxSubjects} items` });
    return [];
  }
  const ids = new Set();
  return list.map((raw, index) => {
    const prefix = `subjects[${index}]`;
    if (!isPlainObject(raw)) {
      details.push({ field: prefix, message: 'Each subject must be an object' });
      return null;
    }
    unknownFields(raw, ['_id', 'name', 'subjectId', 'examDate'], `${prefix}.`, details);
    const result = { examDate: null, subject: null };
    if (raw._id !== undefined) {
      if (!isValidObjectId(raw._id)) details.push({ field: `${prefix}._id`, message: '_id must be a valid MongoDB ObjectId' });
      else if (ids.has(raw._id.toLowerCase())) details.push({ field: `${prefix}._id`, message: 'Duplicate _id' });
      else {
        result._id = raw._id.toLowerCase();
        ids.add(result._id);
      }
    }
    if (raw.subjectId !== undefined && raw.subjectId !== null) {
      if (!isValidObjectId(raw.subjectId)) details.push({ field: `${prefix}.subjectId`, message: 'subjectId must be a valid MongoDB ObjectId' });
      else result.subject = raw.subjectId.toLowerCase();
    }
    // With a subjectId the name is optional: it is then taken from the academic catalogue.
    if (raw.name !== undefined || !result.subject) result.name = readName(raw.name, `${prefix}.name`, details);
    if (raw.examDate !== undefined && raw.examDate !== null) result.examDate = readDate(raw.examDate, `${prefix}.examDate`, details);
    return result;
  });
};

const readAvailability = (list, details) => {
  if (!Array.isArray(list) || list.length < 1 || list.length > DAYS.length) {
    details.push({ field: 'availability', message: 'availability must be an array of 1 to 7 { day, hours } items' });
    return [];
  }
  const seen = new Set();
  return list.map((raw, index) => {
    const prefix = `availability[${index}]`;
    if (!isPlainObject(raw)) {
      details.push({ field: prefix, message: 'Each item must be an object like { "day": "monday", "hours": 2 }' });
      return null;
    }
    unknownFields(raw, ['day', 'hours'], `${prefix}.`, details);
    const day = typeof raw.day === 'string' ? raw.day.trim().toLowerCase() : null;
    if (!DAYS.includes(day)) details.push({ field: `${prefix}.day`, message: `day must be one of: ${DAYS.join(', ')}` });
    else if (seen.has(day)) details.push({ field: `${prefix}.day`, message: `${day} is listed more than once` });
    else seen.add(day);
    if (typeof raw.hours !== 'number' || !(raw.hours >= LIMITS.minHours && raw.hours <= LIMITS.maxHours)) {
      details.push({ field: `${prefix}.hours`, message: `hours must be a number from ${LIMITS.minHours} to ${LIMITS.maxHours}` });
    }
    return { day, hours: raw.hours };
  });
};

const checkBody = (body, fields, partial, details) => {
  if (!isPlainObject(body)) throw ApiError.badRequest('Request body must be a JSON object');
  unknownFields(body, fields, '', details);
  if (partial && !fields.some((field) => body[field] !== undefined)) {
    details.push({ field: 'body', message: `Send at least one of: ${fields.join(', ')}` });
  }
};

// Required on create; validated only when sent on update.
const eachField = (body, fields, partial, details, readers) => {
  const cleaned = {};
  fields.forEach((field) => {
    if (body[field] === undefined) {
      if (!partial) details.push({ field, message: `${field} is required` });
    } else {
      cleaned[field] = readers[field](body[field]);
    }
  });
  return cleaned;
};

// Date rules that involve several fields are checked by the service on the merged plan.
const validatePlanBody = (body, { partial = false } = {}) => {
  const details = [];
  checkBody(body, PLAN_FIELDS, partial, details);
  const cleaned = eachField(body, PLAN_FIELDS, partial, details, {
    name: (value) => readName(value, 'name', details),
    subjects: (value) => readSubjects(value, details),
    availability: (value) => readAvailability(value, details),
    startDate: (value) => readDate(value, 'startDate', details),
    endDate: (value) => readDate(value, 'endDate', details),
  });
  fail(details);
  return cleaned;
};

const readTime = (value, field, details) => {
  if (typeof value !== 'string' || !TIME_PATTERN.test(value)) {
    details.push({ field, message: `${field} must be a 24-hour time (HH:mm)` });
  }
  return value;
};

// endTime > startTime and the plan's date range are checked by the service on the merged session.
const validateSessionBody = (body, { partial = false } = {}) => {
  const details = [];
  checkBody(body, SESSION_FIELDS, partial, details);
  const cleaned = eachField(body, SESSION_FIELDS, partial, details, {
    subjectId: (value) => {
      if (!isValidObjectId(value)) details.push({ field: 'subjectId', message: 'subjectId must be a valid MongoDB ObjectId' });
      return String(value).toLowerCase();
    },
    date: (value) => readDate(value, 'date', details),
    startTime: (value) => readTime(value, 'startTime', details),
    endTime: (value) => readTime(value, 'endTime', details),
    sessionType: (value) => {
      if (!SESSION_TYPES.includes(value)) {
        details.push({ field: 'sessionType', message: `sessionType must be one of: ${SESSION_TYPES.join(', ')}` });
      }
      return value;
    },
  });
  fail(details);
  return cleaned;
};

const validateStatusBody = (body) => {
  const details = [];
  checkBody(body, ['status'], false, details);
  if (!SESSION_STATUSES.includes(body.status)) {
    details.push({ field: 'status', message: `status must be one of: ${SESSION_STATUSES.join(', ')}` });
  }
  fail(details);
  return body.status;
};

/** ?status=&sessionType=&subjectId=&from=&to= ; other query parameters are ignored. */
const validateSessionFilters = (query) => {
  const details = [];
  const filters = {};
  const choice = (key, allowed) => {
    if (query[key] === undefined) return;
    if (!allowed.includes(query[key])) details.push({ field: key, message: `${key} must be one of: ${allowed.join(', ')}` });
    else filters[key] = query[key];
  };
  choice('status', SESSION_STATUSES);
  choice('sessionType', SESSION_TYPES);
  if (query.subjectId !== undefined) {
    if (!isValidObjectId(query.subjectId)) details.push({ field: 'subjectId', message: 'subjectId must be a valid MongoDB ObjectId' });
    else filters.subjectId = query.subjectId;
  }
  ['from', 'to'].forEach((key) => {
    if (query[key] !== undefined) filters[key] = readDate(query[key], key, details);
  });
  if (filters.from && filters.to && filters.from > filters.to) details.push({ field: 'to', message: 'to cannot be before from' });
  fail(details);
  return filters;
};

module.exports = {
  validatePlanBody,
  validateSessionBody,
  validateStatusBody,
  validateSessionFilters,
  LIMITS,
  DAY_MS,
};
