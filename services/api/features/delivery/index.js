const { deliveryRouter, riderRouter } = require('./routes');

module.exports = {
  name: 'delivery',
  description: 'Delivery quotes and rider portal (consumes the Delivery Service)',
  requires: ['discovery', 'restaurants'],
  routes: [
    { path: '/api/delivery', router: deliveryRouter },
    { path: '/api/rider', router: riderRouter },
  ],
};
