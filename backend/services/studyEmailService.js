'use strict';

const { User, StudyPlan, StudySession, EmailNotification } = require('../models');
const { config } = require('../config/env');
const logger = require('../utils/logger');
const { ROLES } = require('../utils/roles');
const { DAY_MS } = require('../validators/studyPlanValidators');
const { toInstant, localDay } = require('../utils/timeZone');
const { sendEmail, isEmailConfigured } = require('./emailService');
const templates = require('./studyEmailTemplates');

// Study Planner emails. Driven by the reminder scheduler, so they work while students are logged out:
//   upcoming  30 minutes before a pending session
//   missed    after a session's end time, when it is still pending
//   pending   once a day, listing incomplete sessions
//   summary   once a day, what was done and what is left
// An email is first recorded (unique key), then built from the data as it is at the moment of sending.

const UPCOMING_LEAD_MS = 30 * 60 * 1000;
const MISSED_MAX_AGE_MS = DAY_MS; // after a long outage, older ones are left to the daily reminder
const PENDING_DAYS = 14; // incomplete sessions older than this are no longer chased
const DAILY_CHECK_MS = 5 * 60 * 1000;
const STUCK_MS = 15 * 60 * 1000;
const SEND_BATCH = 100;
const MAX_ATTEMPTS = 5;
const RETRY_DELAYS_MS = [2, 5, 15, 60].map((minutes) => minutes * 60 * 1000);

const isActive = () => config.studyEmail.enabled && isEmailConfigured();
const toDay = (date) => new Date(date).toISOString().slice(0, 10);
const wallTime = (ms, timeZone) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).format(ms);
const eligible = { emailVerified: true, role: { $ne: ROLES.ADMIN }, timeZone: { $exists: true, $ne: '' } };

/** Records an email once. Returns quietly when it is already there. */
const queue = async ({ student, eventKey, ...fields }) => {
  try {
    await EmailNotification.updateOne(
      { student, eventKey },
      { $setOnInsert: { ...fields, status: 'queued', sendAt: new Date() } },
      { upsert: true }
    );
  } catch (err) {
    if (err.code !== 11000) throw err;
  }
};

const sessionKey = (type, session) => `${type}:${session._id}:${toDay(session.date)}:${session.startTime}`;

/**
 * Called by the scheduler for a pending session. Queues the "upcoming" or "missed" email that is due and returns
 * the later time at which the session must be looked at again (null if none).
 */
const queueSessionEmails = async (session, timeZone, stage, now) => {
  if (!isActive()) return null;
  const date = toDay(session.date);
  const start = toInstant(date, session.startTime, { timeZone });
  const end = toInstant(date, session.endTime, { timeZone });
  const base = { student: session.student, session: session._id };

  if (now < start - UPCOMING_LEAD_MS) return new Date(start - UPCOMING_LEAD_MS);
  if (now < start) await queue({ ...base, type: 'upcoming', eventKey: sessionKey('upcoming', session) });
  // "expired" covers sessions saved after they had already ended: those were never missed.
  else if (stage === 'missed' && now - end <= MISSED_MAX_AGE_MS) {
    await queue({ ...base, type: 'missed', eventKey: sessionKey('missed', session) });
  }
  return null;
};

/** Records today's daily emails for students whose local time has reached the configured one. */
const queueDailyEmails = async (now = Date.now()) => {
  const ids = await StudySession.distinct('student', {
    date: { $gte: new Date(now - (PENDING_DAYS + 2) * DAY_MS), $lte: new Date(now + 2 * DAY_MS) },
  });
  if (!ids.length) return;
  const students = await User.find({ _id: { $in: ids }, ...eligible }).select('timeZone').lean();

  const days = [-1, 0, 1].map((offset) => toDay(now + offset * DAY_MS));
  const existing = await EmailNotification.find({
    student: { $in: students.map((s) => s._id) },
    type: { $in: ['pending', 'summary'] },
    day: { $in: days },
  }).select('student eventKey').lean();
  const done = new Set(existing.map((e) => `${e.student} ${e.eventKey}`));

  for (const student of students) {
    const clock = { timeZone: student.timeZone };
    const day = localDay(now, clock);
    const time = wallTime(now, student.timeZone);
    for (const [type, at] of [['pending', config.studyEmail.pendingTime], ['summary', config.studyEmail.summaryTime]]) {
      const eventKey = `${type}:${day}`;
      if (time >= at && !done.has(`${student._id} ${eventKey}`)) {
        await queue({ student: student._id, type, eventKey, day });
      }
    }
  }
};

/** Sessions with their subject names; sessions of deleted plans are left out. */
const describeSessions = async (studentId, sessions) => {
  const plans = await StudyPlan.find({ student: studentId, _id: { $in: sessions.map((s) => s.plan) } })
    .select('subjects').lean();
  const planById = new Map(plans.map((p) => [String(p._id), p]));
  return sessions
    .filter((s) => planById.has(String(s.plan)))
    .sort((a, b) => a.date - b.date || a.startTime.localeCompare(b.startTime))
    .map((s) => {
      const subject = planById.get(String(s.plan)).subjects.find((x) => String(x._id) === String(s.planSubject));
      return { ...s, subject: subject ? subject.name : 'Study' };
    });
};

const minutesBetween = (start, end) => {
  const value = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return Math.max(0, value(end) - value(start));
};

/** The message for a queued email as things are now, or null when it must no longer be sent. */
const buildMessage = async (email, now = Date.now()) => {
  const student = await User.findOne({ _id: email.student, ...eligible }).select('name email timeZone').lean();
  if (!student || !student.email) return null;
  const clock = { timeZone: student.timeZone };
  const to = (content) => ({ to: student.email, ...content });

  if (email.type === 'upcoming' || email.type === 'missed') {
    const session = await StudySession.findOne({ _id: email.session, student: student._id, status: 'pending' }).lean();
    // Completed, deleted or rescheduled since it was queued.
    if (!session || sessionKey(email.type, session) !== email.eventKey) return null;
    const start = toInstant(toDay(session.date), session.startTime, clock);
    const end = toInstant(toDay(session.date), session.endTime, clock);
    if (email.type === 'upcoming' ? now >= start : now < end || now - end > MISSED_MAX_AGE_MS) return null;
    const [item] = await describeSessions(student._id, [session]);
    if (!item) return null;
    return to((email.type === 'upcoming' ? templates.upcomingEmail : templates.missedEmail)(student.name, item));
  }

  // A daily email belongs to its day; it is not sent late on the next one.
  if (email.day !== localDay(now, clock)) return null;
  const today = new Date(`${email.day}T00:00:00.000Z`);

  if (email.type === 'pending') {
    const sessions = await StudySession.find({
      student: student._id,
      status: 'pending',
      date: { $gte: new Date(today.getTime() - PENDING_DAYS * DAY_MS), $lte: today },
    }).lean();
    const items = await describeSessions(student._id, sessions);
    return items.length ? to(templates.pendingEmail(student.name, items)) : null;
  }

  const dayStart = toInstant(email.day, '00:00', clock);
  const sessions = await StudySession.find({
    student: student._id,
    $or: [{ date: today }, { completedAt: { $gte: new Date(dayStart), $lt: new Date(dayStart + DAY_MS) } }],
  }).lean();
  const items = await describeSessions(student._id, sessions);
  if (!items.length) return null; // no study activity: nothing to summarise
  const completed = items.filter((s) => s.status === 'completed');
  return to(templates.summaryEmail(student.name, {
    day: today,
    completed,
    pending: items.filter((s) => s.status !== 'completed'),
    minutes: completed.reduce((sum, s) => sum + minutesBetween(s.startTime, s.endTime), 0),
  }));
};

// Failures where Brevo certainly did not accept the message. After a timeout or a dropped connection it may
// have, so those are not retried: a missing email is better than a repeated one.
const NOT_SENT_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EDNS', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT']);

const finish = (id, fields) => EmailNotification.updateOne({ _id: id }, { $set: { sendAt: null, ...fields } });
const retryLater = (email, fields = {}) => {
  const delay = RETRY_DELAYS_MS[Math.min(email.attempts, RETRY_DELAYS_MS.length) - 1];
  return finish(email._id, { ...fields, status: 'queued', sendAt: new Date(Date.now() + delay) });
};

/** Sends one claimed email. Returns false when further sending should wait (Brevo is refusing everything). */
const deliver = async (email) => {
  let message;
  try {
    message = await buildMessage(email);
  } catch (err) {
    logger.error(`Study email ${email._id} could not be prepared, will retry: ${err.message}`);
    await (email.attempts < MAX_ATTEMPTS ? retryLater(email) : finish(email._id, { status: 'failed' }));
    return true;
  }
  if (!message) {
    await finish(email._id, { status: 'skipped' });
    return true;
  }

  try {
    await sendEmail(message); // logs the cause of a failure itself, without addresses or keys
  } catch (err) {
    const status = err.httpStatus;
    const notSent = Boolean(status) || NOT_SENT_CODES.has(err.code);
    const lastError = String(status || err.code || 'UNKNOWN');
    if (notSent && status !== 400 && email.attempts < MAX_ATTEMPTS) await retryLater(email, { lastError });
    else {
      await finish(email._id, { status: 'failed', lastError });
      logger.error(`Study "${email.type}" email ${email._id} given up after ${email.attempts} attempt(s) (${lastError}).`);
    }
    return ![401, 403, 429].includes(status);
  }
  await finish(email._id, { status: 'sent', sentAt: new Date(), lastError: null });
  return true;
};

const sendQueued = async (shouldStop = () => false) => {
  // Left "sending" by a process that died: Brevo may have it, so it is closed rather than repeated.
  const stuck = await EmailNotification.updateMany(
    { status: 'sending', updatedAt: { $lt: new Date(Date.now() - STUCK_MS) } },
    { $set: { status: 'failed', sendAt: null, lastError: 'INTERRUPTED' } }
  );
  if (stuck.modifiedCount) logger.warn(`${stuck.modifiedCount} study email(s) were interrupted while sending and will not be repeated.`);

  for (let i = 0; i < SEND_BATCH && !shouldStop(); i += 1) {
    const email = await EmailNotification.findOneAndUpdate(
      { status: 'queued', sendAt: { $lte: new Date() } },
      { $set: { status: 'sending' }, $inc: { attempts: 1 } },
      { sort: { sendAt: 1 }, returnDocument: 'after' }
    ).lean();
    if (!email || !(await deliver(email))) return;
  }
};

let lastDailyCheck = 0;

/** One email pass: record due daily emails (every few minutes), then send what is queued. Never rejects. */
const runEmailPass = async (shouldStop) => {
  if (!isActive()) return;
  try {
    if (Date.now() - lastDailyCheck >= DAILY_CHECK_MS) {
      await queueDailyEmails();
      lastDailyCheck = Date.now();
    }
    await sendQueued(shouldStop);
  } catch (err) {
    logger.error(`Study email pass failed: ${err.message}`);
  }
};

module.exports = { queueSessionEmails, queueDailyEmails, sendQueued, runEmailPass, buildMessage };
