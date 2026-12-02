/**
 * REST client for the Delivery Service. The base URL comes from the Service
 * Registry, so the API never hard-codes where the delivery service runs.
 */
const { HttpError } = require('../../../../shared/errors');
const discovery = require('../discovery/discovery');
const { callRest } = require('../discovery/restClient');

const SERVICE_NAME = 'delivery-service';

async function call(method, path, body) {
  const instance = await discovery.resolve(SERVICE_NAME);
  try {
    const result = await callRest('Delivery Service', method, `${instance.url}${path}`, body);
    if (!result.ok) {
      const message = (result.data && result.data.error) || `Delivery service returned ${result.status}`;
      throw new HttpError(result.status >= 500 ? 502 : result.status, message, result.data && result.data.details);
    }
    return result.data;
  } catch (err) {
    // Forget this instance so the next call discovers another healthy one.
    if (err.unreachable) discovery.invalidate(SERVICE_NAME);
    throw err;
  }
}

const id = (value) => encodeURIComponent(value);

module.exports = {
  getZones: () => call('GET', '/zones').then((d) => d.zones),
  getQuote: (pickup, zoneId) => call('POST', '/quotes', { pickup, zoneId }).then((d) => d.quote),
  createDelivery: (payload) => call('POST', '/deliveries', payload).then((d) => d.delivery),
  getDelivery: (deliveryId) => call('GET', `/deliveries/${id(deliveryId)}`).then((d) => d.delivery),
  listDeliveries: (query = '') => call('GET', `/deliveries${query}`).then((d) => d.deliveries),
  updateStatus: (deliveryId, status) => call('PATCH', `/deliveries/${id(deliveryId)}`, { status }).then((d) => d.delivery),
  cancelDelivery: (deliveryId) => call('PATCH', `/deliveries/${id(deliveryId)}`, { status: 'CANCELLED' }).then((d) => d.delivery),
};
