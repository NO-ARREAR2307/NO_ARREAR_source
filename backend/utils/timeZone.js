'use strict';

// Wall clock <-> instant conversion for IANA time zones, using the runtime's own Intl data (no dependency).

const formatters = new Map();

const formatterFor = (timeZone) => {
  if (!formatters.has(timeZone)) {
    formatters.set(timeZone, new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }));
  }
  return formatters.get(timeZone);
};

/** The canonical zone name, or '' when the value is not a zone this server knows. */
const normalizeTimeZone = (value) => {
  if (typeof value !== 'string' || !value || value.length > 64) return '';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone;
  } catch (err) {
    return '';
  }
};

/** The zone's wall clock at instant `ms`, expressed as if it were UTC. */
const wallClock = (ms, timeZone) => {
  const parts = {};
  formatterFor(timeZone).formatToParts(ms).forEach((p) => { parts[p.type] = Number(p.value); });
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
};

/**
 * The instant (ms) of "YYYY-MM-DD" "HH:mm" for a student: by time zone when known (follows daylight saving),
 * otherwise by the offset their browser reported (Date#getTimezoneOffset).
 */
const toInstant = (date, time, { timeZone, tzOffset = 0 }) => {
  const local = Date.parse(`${date}T${time}:00.000Z`);
  if (!timeZone) return local + tzOffset * 60000;
  const offsetAt = (ms) => wallClock(ms, timeZone) - ms;
  return local - offsetAt(local - offsetAt(local));
};

/** The student's calendar date ("YYYY-MM-DD") at instant `ms`. */
const localDay = (ms, { timeZone, tzOffset = 0 }) =>
  new Date(timeZone ? wallClock(ms, timeZone) : ms - tzOffset * 60000).toISOString().slice(0, 10);

module.exports = { normalizeTimeZone, toInstant, localDay };
