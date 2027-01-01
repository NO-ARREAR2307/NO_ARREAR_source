'use strict';

const { sendSuccess } = require('../utils/apiResponse');
const { validateSyncBody } = require('../validators/notificationValidators');
const service = require('../services/notificationService');
const { rememberTimeZone } = require('../services/reminderScheduler');

// All handlers run after protect. The student is always req.user._id, never a value from the request.

const syncNotifications = async (req, res) => {
  const { tzOffset, timeZone } = validateSyncBody(req.body);
  await rememberTimeZone(req.user, timeZone);
  await service.syncReminders(req.user._id, { tzOffset, timeZone: timeZone || req.user.timeZone });
  const unreadCount = await service.countUnread(req.user._id);
  return sendSuccess(res, { message: 'Notifications updated successfully', data: { unreadCount } });
};

const listNotifications = async (req, res) => {
  const { records, meta } = await service.listNotifications(req.user._id, req.pagination);
  return sendSuccess(res, { message: 'Notifications retrieved successfully', data: records, meta });
};

const markRead = async (req, res) => {
  const data = await service.markRead(req.user._id, req.params.notificationId);
  return sendSuccess(res, { message: 'Notification marked as read', data });
};

const markAllRead = async (req, res) => {
  await service.markAllRead(req.user._id);
  return sendSuccess(res, { message: 'All notifications marked as read' });
};

const deleteNotification = async (req, res) => {
  await service.deleteNotification(req.user._id, req.params.notificationId);
  return sendSuccess(res, { message: 'Notification deleted successfully' });
};

module.exports = { syncNotifications, listNotifications, markRead, markAllRead, deleteNotification };
