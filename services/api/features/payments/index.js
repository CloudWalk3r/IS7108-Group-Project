const fs = require('fs');
const path = require('path');

// Payments go through the SOAP Payment Gateway service; without it this feature stays off.
if (!fs.existsSync(path.join(__dirname, '..', '..', '..', 'payment-soap', 'server.js'))) {
  throw new Error('needs the SOAP Payment Gateway (services/payment-soap), which is not in the project yet');
}

module.exports = {
  name: 'payments',
  description: 'Card payments, refunds and cancellation (consumes the SOAP Payment Gateway)',
  requires: ['checkout', 'delivery', 'discovery'],
  routes: [{ path: '/api/orders', router: require('./routes') }],
};
