/**
 * Delivery endpoints of the QuickBite API (they call the Delivery Service over REST):
 *
 *   GET   /api/delivery/zones              delivery areas
 *   POST  /api/delivery/quotes             { restaurantId, zoneId } -> fee + ETA
 *   GET   /api/rider/deliveries            active deliveries (rider/admin)
 *   PATCH /api/rider/deliveries/:id        { status } rider moves a delivery forward
 */
const express = require('express');
const db = require('../../db');
const { validate } = require('../../../../shared/validate');
const { HttpError } = require('../../../../shared/errors');
const { requireAuth, requireRole } = require('../auth/security');
const delivery = require('./deliveryClient');

const deliveryRouter = express.Router();
const riderRouter = express.Router();

deliveryRouter.get('/zones', async (req, res) => {
  res.json({ zones: await delivery.getZones() });
});

deliveryRouter.post('/quotes', async (req, res) => {
  const body = validate(req.body, {
    restaurantId: { type: 'string', required: true },
    zoneId: { type: 'string', required: true },
  });
  const restaurant = db.get('restaurants', body.restaurantId);
  if (!restaurant) throw new HttpError(404, 'Restaurant not found');
  res.json({ quote: await delivery.getQuote(restaurant.location, body.zoneId) });
});

riderRouter.use(requireAuth, requireRole('rider', 'admin'));

riderRouter.get('/deliveries', async (req, res) => {
  const query = req.query.all === 'true' ? '' : '?active=true';
  const deliveries = await delivery.listDeliveries(query);
  res.json({ count: deliveries.length, deliveries });
});

riderRouter.patch('/deliveries/:id', async (req, res) => {
  const body = validate(req.body, {
    status: { type: 'string', required: true, enum: ['PICKED_UP', 'ON_THE_WAY', 'DELIVERED'] },
  });
  res.json({ delivery: await delivery.updateStatus(req.params.id, body.status) });
});

module.exports = { deliveryRouter, riderRouter };
