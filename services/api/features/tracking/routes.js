/**
 *   GET  /api/orders/:id/tracking   live tracking (pulls from the Delivery Service)
 *   POST /api/webhooks/delivery     webhook receiver (pushed by the Delivery Service, HMAC-signed)
 */
const crypto = require('crypto');
const express = require('express');
const db = require('../../db');
const { webhookSecret } = require('../../../../shared/config');
const { HttpError } = require('../../../../shared/errors');
const { requireAuth } = require('../auth/security');
const { getOwnOrder } = require('../checkout/orders');
const { syncOrder, applyDeliveryStatus } = require('./sync');

const trackingRouter = express.Router();
const webhookRouter = express.Router();

trackingRouter.get('/:id/tracking', requireAuth, async (req, res) => {
  const order = await syncOrder(getOwnOrder(req));
  res.json({ order });
});

function signatureIsValid(req) {
  const received = req.get('X-QuickBite-Signature') || '';
  if (!req.rawBody) return false;
  const expected = `sha256=${crypto.createHmac('sha256', webhookSecret).update(req.rawBody).digest('hex')}`;
  return received.length === expected.length && crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}

webhookRouter.post('/delivery', (req, res) => {
  if (!signatureIsValid(req)) throw new HttpError(401, 'Invalid webhook signature');
  const { event, orderId, status, deliveryId } = req.body || {};
  if (event !== 'delivery.status_changed' || !orderId || !status) throw new HttpError(400, 'Unsupported webhook payload');

  const order = db.get('orders', orderId);
  if (!order) throw new HttpError(404, `Unknown order ${orderId}`);
  if (order.delivery && deliveryId && order.delivery.id !== deliveryId) throw new HttpError(409, 'Delivery does not belong to this order');

  const updated = applyDeliveryStatus(order, status, {}, 'webhook');
  // 200 tells the Delivery Service the event was received, so it will not retry.
  res.json({ received: true, orderStatus: updated.status });
});

module.exports = { trackingRouter, webhookRouter };
