/**
 *   POST /api/orders        place an order (delivery fee from the Delivery Service, optional promo code) -> 201
 *   GET  /api/orders        order history (customer: own, admin: all) ?status=
 *   GET  /api/orders/:id    one order
 */
const express = require('express');
const db = require('../../db');
const { validate } = require('../../../../shared/validate');
const { HttpError } = require('../../../../shared/errors');
const { requireAuth } = require('../auth/security');
const delivery = require('../delivery/deliveryClient');
const promotions = require('../promotions/promotions');
const { CURRENCY, getOwnOrder } = require('./orders');

const router = express.Router();
router.use(requireAuth);

router.post('/', async (req, res) => {
  const body = validate(req.body, {
    restaurantId: { type: 'string', required: true },
    items: { type: 'array', required: true, min: 1, max: 30 },
    zoneId: { type: 'string', required: true },
    address: { type: 'string', required: true, min: 5, max: 200 },
    customerName: { type: 'string', required: true, min: 2, max: 80 },
    customerPhone: { type: 'string', required: true, pattern: /^\+?[0-9 ]{9,15}$/, patternMessage: 'customerPhone must be 9-15 digits' },
    notes: { type: 'string', max: 200 },
    promoCode: { type: 'string', max: 20 },
  });

  const restaurant = db.get('restaurants', body.restaurantId);
  if (!restaurant) throw new HttpError(404, 'Restaurant not found');

  // Prices always come from the server's menu, never from the browser.
  const lines = body.items.map((raw, index) => {
    const line = validate(raw, {
      menuItemId: { type: 'string', required: true },
      quantity: { type: 'integer', required: true, min: 1, max: 20 },
    });
    const item = db.get('menuItems', line.menuItemId);
    if (!item || item.restaurantId !== restaurant.id) {
      throw new HttpError(400, 'Validation failed', [{ field: `items[${index}]`, message: `Item ${line.menuItemId} is not on ${restaurant.name}'s menu` }]);
    }
    if (!item.available) throw new HttpError(409, `${item.name} is currently unavailable`);
    return { menuItemId: item.id, name: item.name, unitPrice: item.price, quantity: line.quantity, lineTotal: item.price * line.quantity };
  });
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);

  const promo = body.promoCode ? promotions.checkPromotion(body.promoCode, subtotal) : null;

  // REST call to the Delivery Service for the fee and ETA.
  const quote = await delivery.getQuote(restaurant.location, body.zoneId);
  if (!quote.deliverable) {
    throw new HttpError(422, `${quote.zone.name} is ${quote.distanceKm} km from ${restaurant.name}, which is outside the delivery range`);
  }

  const discount = promo ? promo.discount : 0;
  const order = db.insert('orders', {
    userId: req.user.id,
    customerName: body.customerName,
    customerPhone: body.customerPhone,
    address: body.address,
    zone: { id: quote.zone.id, name: quote.zone.name },
    notes: body.notes || '',
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    items: lines,
    subtotal,
    promoCode: promo ? promo.promotion.code : null,
    discount,
    deliveryFee: quote.fee,
    total: subtotal - discount + quote.fee,
    currency: CURRENCY,
    distanceKm: quote.distanceKm,
    etaMinutes: quote.etaMinutes,
    status: 'PENDING_PAYMENT',
    payment: null,
    delivery: null,
    history: [{ status: 'PENDING_PAYMENT', at: new Date().toISOString(), note: 'Order placed' }],
  }, 'ORD-');
  if (promo) promotions.recordUse(promo.promotion.id);

  res.status(201).location(`/api/orders/${order.id}`).json({ order });
});

router.get('/', (req, res) => {
  let orders = req.user.role === 'admin' ? db.all('orders') : db.find('orders', (o) => o.userId === req.user.id);
  if (req.query.status) orders = orders.filter((o) => o.status === req.query.status);
  orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ count: orders.length, orders });
});

router.get('/:id', (req, res) => {
  res.json({ order: getOwnOrder(req) });
});

module.exports = router;
