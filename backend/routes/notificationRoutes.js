'use strict';

const express = require('express');
const controller = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { ROLES } = require('../utils/roles');
const { validateObjectIdParam, validatePagination } = require('../validators/commonValidators');

const router = express.Router();

// Mounted at /api/notifications (see routes/index.js). Students only; each sees only their own.
router.use(protect, authorizeRoles(ROLES.STUDENT));

const notificationId = validateObjectIdParam('notificationId');

router.get('/', validatePagination({ defaultLimit: 20, maxLimit: 100 }), controller.listNotifications);
router.post('/sync', controller.syncNotifications); // brings session reminders up to date
router.patch('/read-all', controller.markAllRead);
router.patch('/:notificationId/read', notificationId, controller.markRead);
router.delete('/:notificationId', notificationId, controller.deleteNotification);

module.exports = router;
