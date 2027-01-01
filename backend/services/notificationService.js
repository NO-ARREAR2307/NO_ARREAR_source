'use strict';

const { Notification, StudyPlan, StudySession } = require('../models');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { deliverDue } = require('./pushService');
const { toInstant, localDay } = require('../utils/timeZone');
const { DAY_MS } = require('../validators/studyPlanValidators');

// Phase 4: dashboard notifications. Session reminders are created by the reminder scheduler (Phase 6) and
// brought up to date when the student's app calls syncReminders; both use the same event keys, so each event
// exists once. Every query on behalf of a student includes the student id.

const NOT_FOUND = 'Notification not found';
const MISSED_DAYS = 7; // older missed sessions are no longer reminded about
const UPCOMING_DAYS = 1; // today and tomorrow
const LEAD_MS = 10 * 60 * 1000; // the reminder before a session starts

const toDay = (date) => new Date(date).toISOString().slice(0, 10);
const niceDay = (date) =>
  new Date(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const visible = (studentId) => ({ student: studentId, resolved: false, dismissedAt: null });

// One entry per stage of a session. "ahead" and "soon" have their own wording for revision sessions.
const REMINDERS = Object.freeze({
  ahead: {
    key: 'upcoming_session',
    type: 'upcoming_session',
    title: 'Upcoming study session',
    text: (what) => `${what} is coming up.`,
  },
  aheadRevision: {
    key: 'revision_reminder',
    type: 'revision_reminder',
    title: 'Revision reminder',
    text: (what) => `Time to revise soon: ${what}.`,
  },
  soon: {
    key: 'starting_soon',
    type: 'upcoming_session',
    title: 'Study session starts soon',
    text: (what) => `${what} is about to start.`,
  },
  soonRevision: {
    key: 'starting_soon',
    type: 'revision_reminder',
    title: 'Revision starts soon',
    text: (what) => `Get your revision notes ready: ${what}.`,
  },
  started: {
    key: 'pending_session',
    type: 'pending_session',
    title: 'Study session started',
    text: (what) => `${what} has started. Mark it completed when you finish.`,
  },
  missed: {
    key: 'missed_session',
    type: 'missed_session',
    title: 'Missed study session',
    text: (what) => `${what} was not marked completed. Catch up or reschedule it.`,
  },
});

/**
 * Where a pending session stands at instant `nowMs` for a student on `clock` ({ timeZone } or { tzOffset }):
 * its stage ('later' | 'soon' | 'started' | 'missed' | 'expired') and when the next stage begins.
 */
const sessionStage = (session, clock, nowMs) => {
  const date = toDay(session.date);
  const start = toInstant(date, session.startTime, clock);
  const end = toInstant(date, session.endTime, clock);
  if (nowMs >= end) {
    // A session saved after it was already over (a past entry, or a late-night AI timetable) was never "missed".
    const savedLate = session.createdAt && new Date(session.createdAt).getTime() >= end;
    return { stage: savedLate || nowMs - end > MISSED_DAYS * DAY_MS ? 'expired' : 'missed', nextAt: null };
  }
  if (nowMs >= start) return { stage: 'started', nextAt: new Date(end) };
  if (nowMs >= start - LEAD_MS) return { stage: 'soon', nextAt: new Date(start) };
  return { stage: 'later', nextAt: new Date(start - LEAD_MS) };
};

const buildEvent = (session, plan, stage) => {
  const revision = session.sessionType === 'Revision' && (stage === 'ahead' || stage === 'soon');
  const reminder = REMINDERS[revision ? `${stage}Revision` : stage];
  const subject = plan.subjects.find((s) => String(s._id) === String(session.planSubject));
  const what = `${subject ? subject.name : 'Study'} (${session.sessionType}), ${niceDay(session.date)}, ${session.startTime} to ${session.endTime}`;
  return {
    eventKey: `${reminder.key}:${session._id}:${toDay(session.date)}:${session.startTime}`,
    type: reminder.type,
    title: reminder.title,
    message: reminder.text(what),
    plan: plan._id,
    session: session._id,
  };
};

/**
 * Creates the events that do not exist yet and refreshes the wording of those that do. Read and deleted states
 * are only set on insert, so they survive. Only new events are queued for browser push, so each is pushed once.
 * Returns the ids of the new notifications.
 */
const saveEvents = async (studentId, events) => {
  if (!events.length) return [];
  const operations = events.map(({ eventKey, ...fields }) => ({
    updateOne: {
      filter: { student: studentId, eventKey },
      update: {
        $set: { ...fields, resolved: false },
        $setOnInsert: { read: false, dismissedAt: null, pushAt: new Date(), pushAttempts: 0 },
      },
      upsert: true,
    },
  }));
  let result;
  try {
    result = await Notification.bulkWrite(operations, { ordered: false });
  } catch (err) {
    // Two requests can insert the same event at once; the unique index keeps one, which is what we want.
    const errors = [].concat(err.writeErrors || []);
    const duplicatesOnly = errors.length ? errors.every((e) => e.code === 11000) : err.code === 11000;
    if (!duplicatesOnly) throw err;
    result = err.result;
  }
  return Object.values((result && result.upsertedIds) || {});
};

/** Not awaited by requests: a slow push service must not delay the dashboard or the planner. */
const pushInBackground = (ids) => {
  if (ids.length) deliverDue({ _id: { $in: ids } });
};

const syncReminders = async (studentId, clock) => {
  const startedAt = new Date();
  const now = startedAt.getTime();
  const today = Date.parse(`${localDay(now, clock)}T00:00:00.000Z`);
  const lastUpcomingDay = toDay(today + UPCOMING_DAYS * DAY_MS);

  const sessions = await StudySession.find({
    student: studentId,
    status: 'pending',
    date: { $gte: new Date(today - MISSED_DAYS * DAY_MS), $lte: new Date(today + UPCOMING_DAYS * DAY_MS) },
  }).lean();
  const plans = sessions.length
    ? await StudyPlan.find({ student: studentId, _id: { $in: sessions.map((s) => s.plan) } }).lean()
    : [];
  const planById = new Map(plans.map((p) => [String(p._id), p]));

  const events = [];
  // Oldest first, so the newest session ends up at the top of the list.
  sessions
    .sort((a, b) => a.date - b.date || a.startTime.localeCompare(b.startTime))
    .forEach((session) => {
      const plan = planById.get(String(session.plan));
      let { stage } = sessionStage(session, clock, now);
      if (stage === 'later') stage = toDay(session.date) <= lastUpcomingDay ? 'ahead' : 'expired';
      if (plan && stage !== 'expired') events.push(buildEvent(session, plan, stage));
    });

  pushInBackground(await saveEvents(studentId, events));
  // Reminders that stopped applying (completed, rescheduled, started, too old) are hidden. Ones written since
  // this sync began are left alone: the scheduler may know a later stage.
  await Notification.updateMany(
    {
      student: studentId,
      session: { $ne: null },
      resolved: false,
      eventKey: { $nin: events.map((e) => e.eventKey) },
      updatedAt: { $lt: startedAt },
    },
    { $set: { resolved: true } }
  );
};

/** Scheduler: puts the reminder of the session's current stage on the dashboard, replacing the earlier one. */
const remindSession = async (session, plan, stage) => {
  const event = buildEvent(session, plan, stage);
  const ids = await saveEvents(session.student, [event]);
  await Notification.updateMany(
    { student: session.student, session: session._id, eventKey: { $ne: event.eventKey }, resolved: false },
    { $set: { resolved: true } }
  );
  return ids;
};

const serialize = (n) => ({
  _id: n._id,
  type: n.type,
  title: n.title,
  message: n.message,
  planId: n.plan || null,
  sessionId: n.session || null,
  read: n.read,
  createdAt: n.createdAt,
});

const countUnread = (studentId) => Notification.countDocuments({ ...visible(studentId), read: false });

const listNotifications = async (studentId, { page, limit, skip }) => {
  const filter = visible(studentId);
  const [records, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    countUnread(studentId),
  ]);
  return { records: records.map(serialize), meta: { page, limit, total, totalPages: Math.ceil(total / limit), unreadCount } };
};

const markRead = async (studentId, id) => {
  const updated = await Notification.findOneAndUpdate(
    { ...visible(studentId), _id: id },
    { $set: { read: true } },
    { returnDocument: 'after' }
  );
  if (!updated) throw ApiError.notFound(NOT_FOUND);
  return serialize(updated);
};

const markAllRead = async (studentId) => {
  await Notification.updateMany({ ...visible(studentId), read: false }, { $set: { read: true } });
};

const deleteNotification = async (studentId, id) => {
  const deleted = await Notification.findOneAndUpdate(
    { _id: id, student: studentId, dismissedAt: null },
    { $set: { dismissedAt: new Date() } }
  );
  if (!deleted) throw ApiError.notFound(NOT_FOUND);
};

// ----- Study Planner hooks. A notification problem must never fail the planner action that was already saved. -----

const safely = (action) => async (...args) => {
  try {
    await action(...args);
  } catch (err) {
    logger.error(`Notification update failed: ${err.message}`);
  }
};

const hideSessionReminders = (studentId, sessionId) =>
  Notification.updateMany({ student: studentId, session: sessionId }, { $set: { resolved: true } });

/** Completing a session hides its reminders and may reach the day's target or the whole plan. */
const onSessionStatus = async (studentId, plan, session) => {
  const day = toDay(session.date);
  const dayKey = `day-target:${plan._id}:${day}`;
  const planKey = `plan-target:${plan._id}`;
  const own = { student: studentId, plan: plan._id };

  if (session.status !== 'completed') {
    // The targets are no longer met. The session's own reminder returns with the next sync.
    await Notification.updateMany({ student: studentId, eventKey: { $in: [dayKey, planKey] } }, { $set: { resolved: true } });
    return;
  }

  await hideSessionReminders(studentId, session._id);
  const events = [];
  const motivation = { type: 'motivation', plan: plan._id, session: null };
  if (!(await StudySession.exists({ ...own, date: session.date, status: 'pending' }))) {
    events.push({
      ...motivation,
      eventKey: dayKey,
      title: 'Daily target complete',
      message: `Well done! You finished every session of “${plan.name}” for ${niceDay(session.date)}. Keep the momentum going.`,
    });
  }
  if (!(await StudySession.exists({ ...own, status: 'pending' }))) {
    events.push({
      ...motivation,
      eventKey: planKey,
      title: 'Study plan complete',
      message: `Outstanding! Every session in “${plan.name}” is completed. No arrears in sight.`,
    });
  }
  pushInBackground(await saveEvents(studentId, events));
};

module.exports = {
  sessionStage,
  remindSession,
  hideSessionReminders,
  syncReminders,
  listNotifications,
  countUnread,
  markRead,
  markAllRead,
  deleteNotification,
  onSessionStatus: safely(onSessionStatus),
  onSessionChanged: safely(hideSessionReminders), // edited or rescheduled; the next sync rebuilds its reminder
  onSessionDeleted: safely((studentId, sessionId) => Notification.deleteMany({ student: studentId, session: sessionId })),
  onPlanDeleted: safely((studentId, planId) => Notification.deleteMany({ student: studentId, plan: planId })),
};
