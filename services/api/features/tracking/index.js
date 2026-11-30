const { trackingRouter, webhookRouter } = require('./routes');

module.exports = {
  name: 'tracking',
  description: 'Live order tracking (polling + delivery webhooks)',
  requires: ['checkout', 'delivery'],
  routes: [
    { path: '/api/orders', router: trackingRouter },
    { path: '/api/webhooks', router: webhookRouter },
  ],
};
