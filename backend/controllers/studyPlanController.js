'use strict';

const { sendSuccess } = require('../utils/apiResponse');
const validators = require('../validators/studyPlanValidators');
const service = require('../services/studyPlanService');
const { validateGenerationBody } = require('../validators/studyPlanGenerationValidators');
const { generateTimetable } = require('../services/studyTimetableService');

// All handlers run after protect. The student is always req.user._id, never a value from the request.
// Express 5 forwards rejected promises to the central error handler.

const createPlan = async (req, res) => {
  const data = await service.createPlan(req.user._id, validators.validatePlanBody(req.body));
  return sendSuccess(res, { statusCode: 201, message: 'Study plan created successfully', data });
};

const listPlans = async (req, res) => {
  const { records, meta } = await service.listPlans(req.user._id, req.pagination);
  return sendSuccess(res, { message: 'Study plans retrieved successfully', data: records, meta });
};

const getPlan = async (req, res) => {
  const data = await service.getPlan(req.user._id, req.params.planId);
  return sendSuccess(res, { message: 'Study plan retrieved successfully', data });
};

const updatePlan = async (req, res) => {
  const input = validators.validatePlanBody(req.body, { partial: true });
  const data = await service.updatePlan(req.user._id, req.params.planId, input);
  return sendSuccess(res, { message: 'Study plan updated successfully', data });
};

const deletePlan = async (req, res) => {
  await service.deletePlan(req.user._id, req.params.planId);
  return sendSuccess(res, { message: 'Study plan deleted successfully' });
};

const createSession = async (req, res) => {
  const input = validators.validateSessionBody(req.body);
  const data = await service.createSession(req.user._id, req.params.planId, input);
  return sendSuccess(res, { statusCode: 201, message: 'Study session added successfully', data });
};

const listSessions = async (req, res) => {
  const filters = validators.validateSessionFilters(req.query);
  const { records, meta } = await service.listSessions(req.user._id, req.params.planId, filters, req.pagination);
  return sendSuccess(res, { message: 'Study sessions retrieved successfully', data: records, meta });
};

const getSession = async (req, res) => {
  const data = await service.getSession(req.user._id, req.params.planId, req.params.sessionId);
  return sendSuccess(res, { message: 'Study session retrieved successfully', data });
};

const updateSession = async (req, res) => {
  const input = validators.validateSessionBody(req.body, { partial: true });
  const data = await service.updateSession(req.user._id, req.params.planId, req.params.sessionId, input);
  return sendSuccess(res, { message: 'Study session updated successfully', data });
};

const setSessionStatus = async (req, res) => {
  const status = validators.validateStatusBody(req.body);
  const data = await service.setSessionStatus(req.user._id, req.params.planId, req.params.sessionId, status);
  return sendSuccess(res, { message: `Study session marked as ${status}`, data });
};

const deleteSession = async (req, res) => {
  await service.deleteSession(req.user._id, req.params.planId, req.params.sessionId);
  return sendSuccess(res, { message: 'Study session deleted successfully' });
};

// POST /api/study-plans/generate   (preview only, nothing is saved)
const generatePreview = async (req, res) => {
  const data = await generateTimetable(req.user._id, validateGenerationBody(req.body));
  return sendSuccess(res, { message: 'Study timetable preview generated successfully', data });
};

module.exports = {
  generatePreview,
  createPlan, listPlans, getPlan, updatePlan, deletePlan,
  createSession, listSessions, getSession, updateSession, setSessionStatus, deleteSession,
};
