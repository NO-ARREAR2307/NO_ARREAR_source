'use strict';

const { sendSuccess } = require('../utils/apiResponse');
const { config } = require('../config/env');
const { validateSubscriptionBody, validateEndpointBody } = require('../validators/pushValidators');
const service = require('../services/pushService');

// All handlers run after protect. The student is always req.user._id, never a value from the request.

const getConfig = async (req, res) => {
  const enabled = service.isConfigured();
  return sendSuccess(res, {
    message: 'Push configuration retrieved successfully',
    data: { enabled, publicKey: enabled ? config.push.publicKey : null },
  });
};

const listSubscriptions = async (req, res) => {
  const data = await service.listSubscriptions(req.user._id);
  return sendSuccess(res, { message: 'Subscriptions retrieved successfully', data });
};

const subscribe = async (req, res) => {
  const input = validateSubscriptionBody(req.body);
  const data = await service.saveSubscription(req.user._id, input, req.get('user-agent'));
  return sendSuccess(res, { statusCode: 201, message: 'Browser notifications enabled', data });
};

const unsubscribe = async (req, res) => {
  await service.removeByEndpoint(req.user._id, validateEndpointBody(req.body));
  return sendSuccess(res, { message: 'Browser notifications disabled' });
};

const removeSubscription = async (req, res) => {
  await service.removeById(req.user._id, req.params.subscriptionId);
  return sendSuccess(res, { message: 'Device removed' });
};

const sendTest = async (req, res) => {
  const data = await service.sendTest(req.user._id);
  return sendSuccess(res, { message: 'Test notification sent', data });
};

module.exports = { getConfig, listSubscriptions, subscribe, unsubscribe, removeSubscription, sendTest };
