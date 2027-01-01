'use strict';

const { StudyPlan, StudySession, Subject } = require('../models');
const ApiError = require('../utils/ApiError');
const notifications = require('./notificationService');
const { LIMITS, DAY_MS } = require('../validators/studyPlanValidators');

// Study Planner Phase 1. Every plan and session query includes the student id from the verified JWT, so
// another student's record is answered exactly like a missing one (404).

const PLAN_NOT_FOUND = 'Study plan not found';
const SESSION_NOT_FOUND = 'Study session not found';

const toDay = (date) => (date ? new Date(date).toISOString().slice(0, 10) : null);
const listMeta = ({ page, limit }, total) => ({ page, limit, total, totalPages: Math.ceil(total / limit) });
const invalid = (field, message) => ApiError.badRequest('Validation failed', [{ field, message }]);

const serializePlan = (plan) => ({
  _id: plan._id,
  name: plan.name,
  subjects: plan.subjects.map((s) => ({ _id: s._id, name: s.name, subjectId: s.subject || null, examDate: toDay(s.examDate) })),
  availability: plan.availability.map((a) => ({ day: a.day, hours: a.hours })),
  startDate: toDay(plan.startDate),
  endDate: toDay(plan.endDate),
  durationDays: Math.round((plan.endDate - plan.startDate) / DAY_MS) + 1, // both ends included
  createdAt: plan.createdAt,
  updatedAt: plan.updatedAt,
});

const serializeSession = (session, plan) => {
  const subject = plan.subjects.find((s) => String(s._id) === String(session.planSubject));
  return {
    _id: session._id,
    planId: session.plan,
    subject: { _id: session.planSubject, name: subject ? subject.name : null },
    date: toDay(session.date),
    startTime: session.startTime,
    endTime: session.endTime,
    sessionType: session.sessionType,
    status: session.status,
    completedAt: session.completedAt || null,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
};

const findOwnPlan = async (studentId, planId) => {
  const plan = await StudyPlan.findOne({ _id: planId, student: studentId });
  if (!plan) throw ApiError.notFound(PLAN_NOT_FOUND);
  return plan;
};

const findOwnSession = async (studentId, planId, sessionId) => {
  const session = await StudySession.findOne({ _id: sessionId, plan: planId, student: studentId });
  if (!session) throw ApiError.notFound(SESSION_NOT_FOUND);
  return session;
};

/**
 * Prepares the subjects of a create or update request. An entry keeps its _id (which sessions point at) when the
 * client sends it back, or else when the name matches an existing entry.
 */
const resolveSubjects = async (incoming, existing = []) => {
  const catalogueIds = incoming.map((s) => s.subject).filter(Boolean);
  const records = catalogueIds.length ? await Subject.find({ _id: { $in: catalogueIds }, isActive: { $ne: false } }) : [];
  const catalogue = new Map(records.map((r) => [String(r._id), r]));

  const claimed = new Set(incoming.map((s) => s._id).filter(Boolean));
  const names = new Set();
  return incoming.map((item, index) => {
    if (item.subject && !catalogue.has(item.subject)) throw invalid(`subjects[${index}].subjectId`, 'Subject not found');
    const name = item.name || catalogue.get(item.subject).name;
    const key = name.toLowerCase();
    if (names.has(key)) throw invalid(`subjects[${index}].name`, 'Duplicate subject');
    names.add(key);

    if (item._id) {
      if (!existing.some((s) => String(s._id) === item._id)) throw invalid(`subjects[${index}]._id`, 'No such subject in this plan');
      return { ...item, name };
    }
    const match = existing.find((s) => s.name.toLowerCase() === key && !claimed.has(String(s._id)));
    return match ? { ...item, name, _id: match._id } : { ...item, name };
  });
};

const checkPlanDates = (plan) => {
  if (plan.endDate < plan.startDate) throw invalid('endDate', 'endDate cannot be before startDate');
  if ((plan.endDate - plan.startDate) / DAY_MS + 1 > LIMITS.maxPlanDays) {
    throw invalid('endDate', `A plan cannot be longer than ${LIMITS.maxPlanDays} days`);
  }
  plan.subjects.forEach((subject, index) => {
    if (subject.examDate && subject.examDate < plan.startDate) {
      throw invalid(`subjects[${index}].examDate`, 'examDate cannot be before the plan startDate');
    }
  });
};

const createPlan = async (studentId, input) => {
  if ((await StudyPlan.countDocuments({ student: studentId })) >= LIMITS.maxPlansPerStudent) {
    throw ApiError.conflict(`You can keep at most ${LIMITS.maxPlansPerStudent} study plans. Delete one to create a new plan.`);
  }
  const plan = new StudyPlan({ ...input, subjects: await resolveSubjects(input.subjects), student: studentId });
  checkPlanDates(plan);
  await plan.save();
  return serializePlan(plan);
};

const listPlans = async (studentId, pagination) => {
  const { limit, skip } = pagination;
  const filter = { student: studentId };
  const [plans, total] = await Promise.all([
    StudyPlan.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
    StudyPlan.countDocuments(filter),
  ]);
  return { records: plans.map(serializePlan), meta: listMeta(pagination, total) };
};

const getPlan = async (studentId, planId) => serializePlan(await findOwnPlan(studentId, planId));

const updatePlan = async (studentId, planId, input) => {
  const plan = await findOwnPlan(studentId, planId);
  const changes = { ...input };
  if (input.subjects) changes.subjects = await resolveSubjects(input.subjects, plan.subjects);
  plan.set(changes);
  checkPlanDates(plan);

  // A change must not orphan sessions or leave them outside the plan.
  const own = { plan: plan._id, student: studentId };
  if (input.subjects && (await StudySession.exists({ ...own, planSubject: { $nin: plan.subjects.map((s) => s._id) } }))) {
    throw ApiError.conflict('A removed subject still has study sessions. Delete or reassign those sessions first.');
  }
  if ((input.startDate || input.endDate)
    && (await StudySession.exists({ ...own, $or: [{ date: { $lt: plan.startDate } }, { date: { $gt: plan.endDate } }] }))) {
    throw ApiError.conflict('Some study sessions fall outside the new plan dates. Move or delete them first.');
  }

  await plan.save();
  return serializePlan(plan);
};

const deletePlan = async (studentId, planId) => {
  await findOwnPlan(studentId, planId);
  // Sessions first: if this stops half way, the plan is still there and the delete can be repeated.
  await StudySession.deleteMany({ plan: planId, student: studentId });
  await StudyPlan.deleteOne({ _id: planId, student: studentId });
  await notifications.onPlanDeleted(studentId, planId);
};

const checkSession = (session, plan) => {
  if (!plan.subjects.some((s) => String(s._id) === String(session.planSubject))) {
    throw invalid('subjectId', 'subjectId must be the _id of a subject in this plan');
  }
  if (session.date < plan.startDate || session.date > plan.endDate) {
    throw invalid('date', `date must be between ${toDay(plan.startDate)} and ${toDay(plan.endDate)}`);
  }
  // "HH:mm" strings compare correctly as text. Sessions do not cross midnight.
  if (session.endTime <= session.startTime) throw invalid('endTime', 'endTime must be after startTime');
};

const sessionFields = ({ subjectId, ...rest }) => (subjectId ? { ...rest, planSubject: subjectId } : rest);

const createSession = async (studentId, planId, input) => {
  const plan = await findOwnPlan(studentId, planId);
  if ((await StudySession.countDocuments({ plan: plan._id, student: studentId })) >= LIMITS.maxSessionsPerPlan) {
    throw ApiError.conflict(`A plan can have at most ${LIMITS.maxSessionsPerPlan} study sessions.`);
  }
  const session = new StudySession({ ...sessionFields(input), plan: plan._id, student: studentId });
  checkSession(session, plan);
  await session.save();
  return serializeSession(session, plan);
};

const listSessions = async (studentId, planId, filters, pagination) => {
  const plan = await findOwnPlan(studentId, planId);
  const filter = { plan: plan._id, student: studentId };
  if (filters.status) filter.status = filters.status;
  if (filters.sessionType) filter.sessionType = filters.sessionType;
  if (filters.subjectId) filter.planSubject = filters.subjectId;
  if (filters.from || filters.to) {
    filter.date = {};
    if (filters.from) filter.date.$gte = filters.from;
    if (filters.to) filter.date.$lte = filters.to;
  }
  const { limit, skip } = pagination;
  const [sessions, total] = await Promise.all([
    StudySession.find(filter).sort({ date: 1, startTime: 1, _id: 1 }).skip(skip).limit(limit),
    StudySession.countDocuments(filter),
  ]);
  return { records: sessions.map((s) => serializeSession(s, plan)), meta: listMeta(pagination, total) };
};

const getSession = async (studentId, planId, sessionId) => {
  const plan = await findOwnPlan(studentId, planId);
  return serializeSession(await findOwnSession(studentId, planId, sessionId), plan);
};

const updateSession = async (studentId, planId, sessionId, input) => {
  const plan = await findOwnPlan(studentId, planId);
  const session = await findOwnSession(studentId, planId, sessionId);
  session.set(sessionFields(input));
  checkSession(session, plan);
  await session.save();
  await notifications.onSessionChanged(studentId, session._id);
  return serializeSession(session, plan);
};

const setSessionStatus = async (studentId, planId, sessionId, status) => {
  const plan = await findOwnPlan(studentId, planId);
  const session = await findOwnSession(studentId, planId, sessionId);
  // Repeating the same status changes nothing, so completedAt keeps the first completion time.
  if (session.status !== status) {
    session.status = status;
    session.completedAt = status === 'completed' ? new Date() : null;
    await session.save();
  }
  await notifications.onSessionStatus(studentId, plan, session);
  return serializeSession(session, plan);
};

const deleteSession = async (studentId, planId, sessionId) => {
  const deleted = await StudySession.findOneAndDelete({ _id: sessionId, plan: planId, student: studentId });
  if (!deleted) throw ApiError.notFound(SESSION_NOT_FOUND);
  await notifications.onSessionDeleted(studentId, sessionId);
};

module.exports = {
  resolveSubjects, checkPlanDates, // shared with studyTimetableService
  createPlan, listPlans, getPlan, updatePlan, deletePlan,
  createSession, listSessions, getSession, updateSession, setSessionStatus, deleteSession,
};
