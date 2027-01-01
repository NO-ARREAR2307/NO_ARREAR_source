'use strict';

const express = require('express');
const controller = require('../controllers/pushController');
const { protect } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { pushTestLimiter } = require('../middleware/rateLimiter');
const { ROLES } = require('../utils/roles');
const { validateObjectIdParam } = require('../validators/commonValidators');

const router = express.Router();

// Mounted at /api/push (see routes/index.js). Students only; each manages only their own subscriptions.
router.use(protect, authorizeRoles(ROLES.STUDENT));

router.get('/config', controller.getConfig);
router.get('/subscriptions', controller.listSubscriptions);
router.post('/subscriptions', controller.subscribe);
router.delete('/subscriptions', controller.unsubscribe); // this browser, by its endpoint
router.delete('/subscriptions/:subscriptionId', validateObjectIdParam('subscriptionId'), controller.removeSubscription);
router.post('/test', pushTestLimiter, controller.sendTest);

module.exports = router;
