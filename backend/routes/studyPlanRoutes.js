'use strict';

const express = require('express');
const controller = require('../controllers/studyPlanController');
const { protect } = require('../middleware/authMiddleware');
const { validateObjectIdParam, validatePagination } = require('../validators/commonValidators');
const { studyTimetableLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

// Mounted at /api/study-plans (see routes/index.js). protect runs first on every route.
router.use(protect);

const planId = validateObjectIdParam('planId');
const ids = [planId, validateObjectIdParam('sessionId')];

router.post('/generate', studyTimetableLimiter, controller.generatePreview); // AI preview, saves nothing
router.post('/', controller.createPlan);
router.get('/', validatePagination({ defaultLimit: 10, maxLimit: 50 }), controller.listPlans);
router.get('/:planId', planId, controller.getPlan);
router.put('/:planId', planId, controller.updatePlan);
router.delete('/:planId', planId, controller.deletePlan); // also deletes the plan's sessions

router.post('/:planId/sessions', planId, controller.createSession);
router.get('/:planId/sessions', planId, validatePagination({ defaultLimit: 20, maxLimit: 100 }), controller.listSessions);
router.get('/:planId/sessions/:sessionId', ids, controller.getSession);
router.put('/:planId/sessions/:sessionId', ids, controller.updateSession);
router.patch('/:planId/sessions/:sessionId/status', ids, controller.setSessionStatus); // completed | pending
router.delete('/:planId/sessions/:sessionId', ids, controller.deleteSession);

module.exports = router;
