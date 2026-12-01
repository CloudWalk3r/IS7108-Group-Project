/**
 * Starts a second Delivery Service instance on port 4201 (npm run start:delivery2).
 * Both instances register with the Service Registry under the same name, so
 * the API spreads lookups across them and fails over if one is stopped.
 */
const path = require('path');

process.env.DELIVERY_PORT = process.env.DELIVERY_PORT || '4201';
process.env.DELIVERY_INSTANCE = process.env.DELIVERY_INSTANCE || 'delivery-2';
require(path.join(__dirname, '..', 'services', 'delivery', 'server.js'));
