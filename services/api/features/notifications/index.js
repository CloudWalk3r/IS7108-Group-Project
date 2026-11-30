/**
 * Customer notifications. Listens for 'order.status' events on the event bus
 * (published whenever an order changes status, including by delivery webhooks)
 * and stores a message for the customer.
 */
const MESSAGES = {
  CONFIRMED: (o) => `Order ${o.id} is confirmed${o.delivery && o.delivery.rider ? ` - ${o.delivery.rider.name} will deliver it` : ''}.`,
  PAYMENT_FAILED: (o) => `Payment for order ${o.id} was declined. You can try another card.`,
  PICKED_UP: (o) => `Your rider picked up order ${o.id} from ${o.restaurantName}.`,
  ON_THE_WAY: (o) => `Order ${o.id} is on the way to ${o.zone.name}.`,
  DELIVERED: (o) => `Order ${o.id} was delivered. Enjoy your meal, and leave a review!`,
  CANCELLED: (o) => `Order ${o.id} was cancelled${o.payment && o.payment.status === 'REFUNDED' ? ' and your payment was refunded' : ''}.`,
};

module.exports = {
  name: 'notifications',
  description: 'Order status notifications (event bus subscriber)',
  requires: ['checkout'],
  routes: [{ path: '/api/notifications', router: require('./routes') }],
  init({ db, events }) {
    events.on('order.status', ({ order, status }) => {
      const message = MESSAGES[status];
      if (!message) return;
      db.insert('notifications', { userId: order.userId, orderId: order.id, status, message: message(order), read: false }, 'n-');
    });
  },
};
