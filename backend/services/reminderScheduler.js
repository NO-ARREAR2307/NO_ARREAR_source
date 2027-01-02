'use strict';

const { User, StudyPlan, StudySession } = require('../models');
const logger = require('../utils/logger');
const { config } = require('../config/env');
const { ROLES } = require('../utils/roles');
const { DAY_MS } = require('../validators/studyPlanValidators');
const { sessionStage, remindSession, hideSessionReminders } = require('./notificationService');
const { deliverDue } = require('./pushService');
const { queueSessionEmails, runEmailPass } = require('./studyEmailService');

// Phase 6: automated study reminders. The schedule lives in the database (StudySession.reminderAt), so nothing
// is lost on a restart, and several server processes can run this: a session is claimed atomically and the
// unique notification event key prevents duplicates in every case.

const BATCH = 100;
const MAX_BATCHES = 20; // per run; what is left is picked up by the next one
const LEASE_MS = 2 * 60 * 1000; // a claimed session that was not finished becomes due again after this
const LOOKBACK_DAYS = 9; // covers the missed-session window in every time zone

const recentPending = (extra) => ({
  ...extra,
  status: 'pending',
  date: { $gte: new Date(Date.now() - LOOKBACK_DAYS * DAY_MS) },
});

/** Stores the student's time zone; when it is new or changed, their sessions are scheduled again. */
const rememberTimeZone = async (user, timeZone) => {
  if (!timeZone || user.timeZone === timeZone) return;
  // Sessions first: if this stops half way, the zone is still "changed" and the next request repeats it.
  await StudySession.updateMany(recentPending({ student: user._id }), { $set: { reminderAt: new Date() } });
  await User.updateOne({ _id: user._id }, { $set: { timeZone } });
};

/**
 * Makes sessions saved before the scheduler existed, and ones waiting for a later time, due once more, so that
 * newer reminder times (such as the 30-minute email) apply to them. Safe to repeat on every start.
 */
const backfill = () =>
  StudySession.updateMany(
    recentPending({ $or: [{ reminderAt: { $exists: false } }, { reminderAt: { $gt: new Date() } }] }),
    { $set: { reminderAt: new Date() } }
  );

const processSession = async (due, plans, students) => {
  // Claim: only the process that moves reminderAt on from the value it read may continue.
  const lease = new Date(Date.now() + LEASE_MS);
  const session = await StudySession.findOneAndUpdate(
    { _id: due._id, status: 'pending', reminderAt: due.reminderAt },
    { $set: { reminderAt: lease } },
    { returnDocument: 'after', timestamps: false }
  ).lean();
  if (!session) return [];

  const plan = plans.get(String(session.plan));
  const student = students.get(String(session.student));
  let nextAt = null;
  let created = [];
  // Without a known time zone the session is parked; rememberTimeZone schedules it when the student returns.
  if (plan && student && student.timeZone) {
    const now = Date.now();
    const { stage, nextAt: next } = sessionStage(session, { timeZone: student.timeZone }, now);
    const emailAt = await queueSessionEmails(session, student.timeZone, stage, now);
    nextAt = emailAt && (!next || emailAt < next) ? emailAt : next;
    if (stage !== 'later' && stage !== 'expired') created = await remindSession(session, plan, stage);
  }

  const finished = await StudySession.updateOne(
    { _id: session._id, status: 'pending', reminderAt: lease },
    { $set: { reminderAt: nextAt } },
    { timestamps: false }
  );
  if (!finished.matchedCount) {
    // Completed, deleted or rescheduled while the reminder was being written.
    await hideSessionReminders(session.student, session._id);
    return [];
  }
  return created;
};

const processDueSessions = async () => {
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const due = await StudySession.find({ reminderAt: { $lte: new Date() } })
      .sort({ reminderAt: 1 })
      .limit(BATCH)
      .select('plan student reminderAt')
      .lean();
    if (!due.length) return;

    const [plans, students] = await Promise.all([
      StudyPlan.find({ _id: { $in: due.map((s) => s.plan) } }).select('subjects').lean(),
      User.find({ _id: { $in: due.map((s) => s.student) }, role: { $ne: ROLES.ADMIN } }).select('timeZone').lean(),
    ]);
    const byId = (list) => new Map(list.map((item) => [String(item._id), item]));
    const planById = byId(plans);
    const studentById = byId(students);

    const created = [];
    for (const session of due) {
      try {
        created.push(...(await processSession(session, planById, studentById)));
      } catch (err) {
        // The lease runs out and the session is tried again; the others are not held up.
        logger.error(`Reminder for session ${session._id} failed: ${err.message}`);
      }
    }
    if (created.length) await deliverDue({ _id: { $in: created } });
    if (due.length < BATCH) return;
  }
};

let stopping = false;
let emailRun = null;

/** Emails are sent beside the reminder loop, never inside it: a slow Brevo must not delay push reminders. */
const startEmailPass = () => {
  if (!emailRun) emailRun = runEmailPass(() => stopping).finally(() => { emailRun = null; });
  return emailRun;
};

/** One pass: due reminders, then push retries, then (without waiting) emails. Never rejects. */
const runOnce = async () => {
  try {
    await processDueSessions();
  } catch (err) {
    logger.error(`Reminder scheduler run failed: ${err.message}`);
  }
  await deliverDue();
  startEmailPass();
};

let timer = null;
let running = null;
let active = false;

// The next run is timed from the end of the previous one, so runs never overlap.
const tick = () => {
  running = runOnce().finally(() => {
    running = null;
    if (active) timer = setTimeout(tick, config.scheduler.intervalMs);
  });
};

const start = () => {
  if (active || !config.scheduler.enabled) return;
  active = true;
  stopping = false;
  logger.info(`Study reminder scheduler started (every ${config.scheduler.intervalMs / 1000} s).`);
  running = backfill()
    .catch((err) => logger.error(`Reminder backfill failed: ${err.message}`))
    .then(() => { if (active) tick(); });
};

const stop = async () => {
  active = false;
  stopping = true; // no further email is started; the one being sent is finished
  clearTimeout(timer);
  await running;
  await emailRun;
};

module.exports = { start, stop, runOnce, startEmailPass, backfill, rememberTimeZone };
