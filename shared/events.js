/**
 * In-process event bus shared by the API features.
 * Lets features react to each other without importing each other, e.g.
 * tracking publishes 'order.status' and notifications subscribes to it.
 *
 * Events in use:
 *   'order.status'  { order, status, note }    an order changed status
 *   'interaction'   { direction, protocol, ... } a web-service call happened (for the Inspector)
 */
const { EventEmitter } = require('events');

const bus = new EventEmitter();
bus.setMaxListeners(50);

module.exports = bus;
