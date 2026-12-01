/**
 * SOAP client for the Payment Gateway.
 *
 * 1. Discovers the payment service endpoint through the Service Registry.
 * 2. Downloads its WSDL; node-soap generates one JavaScript method per WSDL
 *    operation (ProcessPaymentAsync, GetPaymentStatusAsync, ...).
 * 3. Adds the merchant <AuthHeader> SOAP header to every request.
 * 4. Converts SOAP Faults into PaymentFaultError so routes can map them to HTTP errors.
 */
const soap = require('soap');
const { paymentMerchant } = require('../../../../shared/config');
const { HttpError } = require('../../../../shared/errors');
const events = require('../../../../shared/events');
const discovery = require('../discovery/discovery');

const SERVICE_NAME = 'payment-service';
const NAMESPACE = 'http://quickbite.lk/payment';
const clients = new Map();

class PaymentFaultError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function unavailable() {
  discovery.invalidate(SERVICE_NAME);
  clients.clear();
  return new HttpError(503, 'Payment gateway is unavailable. Please try again shortly.');
}

async function getClient() {
  const instance = await discovery.resolve(SERVICE_NAME);
  if (clients.has(instance.url)) return clients.get(instance.url);

  const client = await soap.createClientAsync(`${instance.url}?wsdl`, { endpoint: instance.url });
  client.addSoapHeader(
    `<tns:AuthHeader xmlns:tns="${NAMESPACE}">` +
      `<tns:merchantId>${paymentMerchant.merchantId}</tns:merchantId>` +
      `<tns:apiKey>${paymentMerchant.apiKey}</tns:apiKey>` +
    '</tns:AuthHeader>',
  );
  clients.set(instance.url, client);
  return client;
}

async function invoke(operation, args) {
  let client;
  try {
    client = await getClient();
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw unavailable();
  }

  const started = Date.now();
  const announce = (status, requestBody, responseBody) => events.emit('interaction', {
    direction: 'OUT', protocol: 'SOAP', format: 'XML', from: 'QuickBite API', to: 'Payment Gateway',
    method: `POST (SOAPAction: ${operation})`, url: client.endpoint || client.wsdl.uri,
    status, durationMs: Date.now() - started, requestBody, responseBody,
  });

  try {
    const [result, rawResponse, , rawRequest] = await client[`${operation}Async`](args);
    announce(200, rawRequest, rawResponse);
    return result;
  } catch (err) {
    announce(
      err.response ? err.response.status : 0,
      err.response && err.response.config ? err.response.config.data : undefined,
      err.body || err.message,
    );
    const fault = err.root && err.root.Envelope && err.root.Envelope.Body && err.root.Envelope.Body.Fault;
    if (fault) {
      const detail = fault.detail && fault.detail.PaymentFault;
      throw new PaymentFaultError(detail ? detail.code : fault.faultcode, detail ? detail.message : fault.faultstring);
    }
    throw unavailable();
  }
}

/** node-soap returns a single object instead of an array when a list has one item. */
function asArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

module.exports = {
  PaymentFaultError,
  processPayment: (args) => invoke('ProcessPayment', args),
  getPaymentStatus: (transactionId) => invoke('GetPaymentStatus', { transactionId }),
  refundPayment: (transactionId, reason) => invoke('RefundPayment', { transactionId, reason }),
  async getSettlementReport(date, currency = 'LKR') {
    const report = await invoke('GetSettlementReport', { date, currency });
    return { ...report, transactions: asArray(report.transactions && report.transactions.transaction) };
  },
};
