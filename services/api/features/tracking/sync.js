/**
 * Keeps an order's status in line with its delivery. Used both when the
 * browser polls (GET /tracking) and when the Delivery Service pushes a webhook.
 */
const db = require('../../db');
const delivery = require('../delivery/deliveryClient');
const { setStatus } = require('../checkout/orders');

const ACTIVE_STATUSES = ['CONFIRMED', 'PICKED_UP', 'ON_THE_WAY'];
const DELIVERY_TO_ORDER_STATUS = {
  ASSIGNED: 'CONFIRMED',
  PICKED_UP: 'PICKED_UP',
  ON_THE_WAY: 'ON_THE_WAY',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
};
const DELIVERY_NOTES = {
  ASSIGNED: 'Rider assigned',
  PICKED_UP: 'Your rider has picked up the order',
  ON_THE_WAY: 'Your rider is on the way',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Delivery cancelled',
};

/** Applies a delivery status (from polling or a webhook) to the order. */
function applyDeliveryStatus(order, deliveryStatus, extra = {}) {
  const status = DELIVERY_TO_ORDER_STATUS[deliveryStatus];
  if (!status || !ACTIVE_STATUSES.includes(order.status)) return order;
  const deliveryInfo = { ...order.delivery, ...extra, status: deliveryStatus };
  if (status === order.status) return db.update('orders', order.id, { delivery: deliveryInfo });
  return setStatus(order, status, DELIVERY_NOTES[deliveryStatus], { delivery: deliveryInfo });
}

/** Polls the Delivery Service (REST GET) for the latest state of the order's delivery. */
async function syncOrder(order) {
  if (!order.delivery || !ACTIVE_STATUSES.includes(order.status)) return order;
  try {
    const live = await delivery.getDelivery(order.delivery.id);
    return applyDeliveryStatus(order, live.status, {
      progress: live.progress,
      secondsRemaining: live.secondsRemaining,
      riderLocation: live.riderLocation,
      servedBy: live.servedBy,
    });
  } catch {
    return { ...order, trackingUnavailable: true };
  }
}

module.exports = { ACTIVE_STATUSES, applyDeliveryStatus, syncOrder };
