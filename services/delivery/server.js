/**
 * Delivery Service - RESTful web service (JSON)
 *
 *   GET    /api/v1/zones                 delivery areas
 *   POST   /api/v1/quotes                delivery fee + ETA for a route
 *   POST   /api/v1/deliveries            create a delivery job (assigns a rider); optional callbackUrl for webhooks
 *   GET    /api/v1/deliveries            list jobs (?orderId=&active=true)
 *   GET    /api/v1/deliveries/:id        job with live tracking state
 *   PATCH  /api/v1/deliveries/:id        { "status": "PICKED_UP" | "ON_THE_WAY" | "DELIVERED" | "CANCELLED" }
 */
const express = require('express');
const { ports, urls } = require('../../shared/config');
const JsonStore = require('../../shared/jsonStore');
const { validate } = require('../../shared/validate');
const { HttpError, notFound, errorHandler } = require('../../shared/errors');
const zones = require('./zones');
const { RIDERS, STATUS_ORDER, quote, trackingState } = require('./pricing');
const { startWebhookDispatcher } = require('./webhooks');

const INSTANCE = process.env.DELIVERY_INSTANCE || 'delivery-1';
const LOG = `[delivery:${INSTANCE}]`;

// The registry client belongs to the service discovery module; until it is in
// the project this service runs without registering.
function loadRegistryClient() {
  try {
    return require('../../shared/registryClient');
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND' && err.message.includes('registryClient')) return null;
    throw err;
  }
}

// Shared so that several instances can serve the same deliveries.
const store = new JsonStore('deliveries.json', { deliveries: [] }, { shared: true });
const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.set('X-Served-By', INSTANCE);
  next();
});

const locationSchema = {
  lat: { type: 'number', required: true, min: -90, max: 90 },
  lng: { type: 'number', required: true, min: -180, max: 180 },
};

function findZone(zoneId) {
  const zone = zones.find((z) => z.id === zoneId);
  if (!zone) throw new HttpError(400, `Unknown delivery zone '${zoneId}'`, [{ field: 'zoneId', message: 'Use GET /api/v1/zones for valid values' }]);
  return zone;
}

function withTracking(delivery) {
  const { notifiedStatus, failedStatus, webhookAttempts, ...rest } = delivery;
  return { ...rest, ...trackingState(delivery), servedBy: INSTANCE };
}

function getOr404(id) {
  const delivery = store.get('deliveries', id);
  if (!delivery) throw new HttpError(404, 'Delivery not found');
  return delivery;
}

app.get('/api/v1/zones', (req, res) => {
  res.json({ count: zones.length, zones });
});

app.post('/api/v1/quotes', (req, res) => {
  const body = validate(req.body, {
    pickup: { type: 'object', required: true },
    zoneId: { type: 'string', required: true },
  });
  const pickup = validate(body.pickup, locationSchema);
  const zone = findZone(body.zoneId);
  res.json({ quote: { ...quote(pickup, zone), zone } });
});

app.post('/api/v1/deliveries', (req, res) => {
  const body = validate(req.body, {
    orderId: { type: 'string', required: true, max: 60 },
    restaurantName: { type: 'string', required: true, max: 100 },
    pickup: { type: 'object', required: true },
    zoneId: { type: 'string', required: true },
    customerName: { type: 'string', required: true, max: 100 },
    customerPhone: { type: 'string', required: true, max: 20 },
    address: { type: 'string', required: true, max: 200 },
    callbackUrl: { type: 'string', max: 300, pattern: /^https?:\/\/.+/, patternMessage: 'callbackUrl must be an http(s) URL' },
  });
  const pickup = validate(body.pickup, locationSchema);
  const zone = findZone(body.zoneId);
  const routeQuote = quote(pickup, zone);
  if (!routeQuote.deliverable) {
    throw new HttpError(422, `Address is ${routeQuote.distanceKm} km away; maximum delivery distance exceeded`);
  }

  const existing = store.findOne('deliveries', (d) => d.orderId === body.orderId && d.status !== 'CANCELLED');
  if (existing) throw new HttpError(409, `Order ${body.orderId} already has delivery ${existing.id}`);

  const delivery = store.insert('deliveries', {
    orderId: body.orderId,
    restaurantName: body.restaurantName,
    customerName: body.customerName,
    customerPhone: body.customerPhone,
    address: body.address,
    zone: { id: zone.id, name: zone.name },
    pickup,
    dropoff: { lat: zone.lat, lng: zone.lng },
    distanceKm: routeQuote.distanceKm,
    fee: routeQuote.fee,
    etaMinutes: routeQuote.etaMinutes,
    rider: RIDERS[Math.floor(Math.random() * RIDERS.length)],
    riderStatus: 'ASSIGNED',
    status: 'ACTIVE',
    callbackUrl: body.callbackUrl || null,
  }, 'DLV-');

  console.log(`${LOG} delivery ${delivery.id} created for order ${delivery.orderId}`);
  res.status(201).location(`/api/v1/deliveries/${delivery.id}`).json({ delivery: withTracking(delivery) });
});

app.get('/api/v1/deliveries', (req, res) => {
  let list = store.all('deliveries').map(withTracking);
  if (req.query.orderId) list = list.filter((d) => d.orderId === req.query.orderId);
  if (req.query.active === 'true') list = list.filter((d) => !['DELIVERED', 'CANCELLED'].includes(d.status));
  list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ count: list.length, deliveries: list });
});

app.get('/api/v1/deliveries/:id', (req, res) => {
  res.json({ delivery: withTracking(getOr404(req.params.id)) });
});

// Riders move a delivery forward; customers/the API can cancel before pickup.
app.patch('/api/v1/deliveries/:id', (req, res) => {
  const body = validate(req.body, {
    status: { type: 'string', required: true, enum: ['PICKED_UP', 'ON_THE_WAY', 'DELIVERED', 'CANCELLED'] },
  });
  const delivery = getOr404(req.params.id);
  const { status: current } = trackingState(delivery);

  if (current === 'CANCELLED') throw new HttpError(409, 'Delivery is already cancelled');
  if (current === 'DELIVERED') throw new HttpError(409, 'Delivery is already completed');

  let changes;
  if (body.status === 'CANCELLED') {
    if (current !== 'ASSIGNED') throw new HttpError(409, 'Cannot cancel: the rider has already picked up the order');
    changes = { status: 'CANCELLED', cancelledAt: new Date().toISOString() };
  } else {
    if (STATUS_ORDER.indexOf(body.status) <= STATUS_ORDER.indexOf(current)) {
      throw new HttpError(409, `Delivery is already ${current}; status can only move forward`);
    }
    changes = { riderStatus: body.status, [`${body.status.toLowerCase()}At`]: new Date().toISOString() };
  }

  const updated = store.update('deliveries', delivery.id, changes);
  console.log(`${LOG} delivery ${delivery.id} -> ${body.status}`);
  res.json({ delivery: withTracking(updated) });
});

app.get('/health', (req, res) => res.json({ status: 'UP', service: 'delivery-service', instance: INSTANCE }));

app.use(notFound);
app.use(errorHandler);

app.listen(ports.delivery, () => {
  console.log(`${LOG} REST Delivery Service listening on ${urls.delivery}/api/v1`);
  startWebhookDispatcher(store, trackingState, LOG);
  const registry = loadRegistryClient();
  if (!registry) {
    console.log(`${LOG} service discovery not added to the project yet; running without registering`);
    return;
  }
  registry.registerWithRegistry({
    name: 'delivery-service',
    url: `${urls.delivery}/api/v1`,
    type: 'REST',
    description: `Delivery quotes, rider assignment, tracking and webhooks (${INSTANCE})`,
    endpoints: [
      { method: 'GET', path: '/zones' },
      { method: 'POST', path: '/quotes' },
      { method: 'POST', path: '/deliveries' },
      { method: 'GET', path: '/deliveries/:id' },
      { method: 'PATCH', path: '/deliveries/:id' },
    ],
  });
});
