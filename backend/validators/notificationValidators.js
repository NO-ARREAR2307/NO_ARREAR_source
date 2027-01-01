'use strict';

const ApiError = require('../utils/ApiError');
const { normalizeTimeZone } = require('../utils/timeZone');

// Time zones range from UTC-12 to UTC+14; getTimezoneOffset() is negative east of UTC.
const MIN_OFFSET = -840;
const MAX_OFFSET = 720;

/**
 * Body of POST /api/notifications/sync: { tzOffset?, timeZone? }. tzOffset is Date#getTimezoneOffset();
 * timeZone is the browser's IANA zone. A zone this server does not know is ignored.
 */
const validateSyncBody = (body = {}) => {
  const { tzOffset = 0, timeZone } = body;
  if (timeZone !== undefined && typeof timeZone !== 'string') {
    throw ApiError.badRequest('Validation failed', [{ field: 'timeZone', message: 'timeZone must be text' }]);
  }
  if (!Number.isInteger(tzOffset) || tzOffset < MIN_OFFSET || tzOffset > MAX_OFFSET) {
    throw ApiError.badRequest('Validation failed', [
      { field: 'tzOffset', message: `tzOffset must be a whole number of minutes from ${MIN_OFFSET} to ${MAX_OFFSET}` },
    ]);
  }
  return { tzOffset, timeZone: normalizeTimeZone(timeZone) };
};

module.exports = { validateSyncBody };
