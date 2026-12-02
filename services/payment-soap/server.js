/**
 * Payment Gateway - SOAP web service
 *
 * Simulates a bank's card payment gateway. Exposes four SOAP operations
 * described in payment.wsdl:
 *   ProcessPayment, GetPaymentStatus, RefundPayment, GetSettlementReport
 *
 * WSDL:      GET  http://localhost:4100/soap/payment?wsdl
 * Endpoint:  POST http://localhost:4100/soap/payment   (Content-Type: text/xml)
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const soap = require('soap');
const { ports, urls, paymentMerchant } = require('../../shared/config');
const JsonStore = require('../../shared/jsonStore');
const rules = require('./paymentRules');

// The registry client belongs to the service discovery module; until it is in
// the project this service runs without registering.
function loadRegistryClient() {
  try {
    return require('../../shared/registryClient');
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND' && err.message.includes('registryClient')) return null;
    throw err;
  }
}

const SOAP_PATH = '/soap/payment';
const SERVICE_URL = `${urls.payment}${SOAP_PATH}`;
const wsdlXml = fs.readFileSync(path.join(__dirname, 'payment.wsdl'), 'utf8').replaceAll('{{SERVICE_URL}}', SERVICE_URL);

const store = new JsonStore('payments.json', { transactions: [] });

/** Builds a SOAP 1.1 <soap:Fault>; node-soap serialises this object into the response envelope. */
function soapFault(code, message, faultcode = 'soap:Client') {
  return {
    Fault: {
      faultcode,
      faultstring: message,
      detail: { PaymentFault: { code, message } },
      // SOAP 1.1 over HTTP requires faults to be returned with status 500.
      statusCode: 500,
    },
  };
}

function authenticate(headers) {
  const auth = headers && headers.AuthHeader;
  if (!auth || auth.merchantId !== paymentMerchant.merchantId || auth.apiKey !== paymentMerchant.apiKey) {
    throw soapFault('AUTHENTICATION_FAILED', 'Missing or invalid merchant credentials in SOAP AuthHeader');
  }
}

function findTransaction(transactionId) {
  if (!transactionId) throw soapFault('INVALID_REQUEST', 'transactionId is required');
  const txn = store.get('transactions', String(transactionId));
  if (!txn) throw soapFault('TRANSACTION_NOT_FOUND', `No transaction with id ${transactionId}`);
  return txn;
}

// Shape of the service object must mirror the WSDL: Service -> Port -> Operation.
const paymentService = {
  PaymentGatewayService: {
    PaymentGatewayPort: {
      async ProcessPayment(args, _cb, headers) {
        authenticate(headers);

        const problem = rules.validatePaymentRequest(args);
        if (problem) throw soapFault(problem.code, problem.message);

        const orderId = String(args.orderId);
        const alreadyPaid = store.findOne('transactions', (t) => t.orderId === orderId && t.status === 'APPROVED');
        if (alreadyPaid) throw soapFault('DUPLICATE_PAYMENT', `Order ${orderId} is already paid (transaction ${alreadyPaid.id})`);

        const cardNumber = rules.digitsOnly(args.cardNumber);
        const amount = Number(args.amount);
        const decision = rules.authorise(cardNumber, amount, args.currency);

        const txn = store.insert('transactions', {
          id: JsonStore.newId('TXN-').toUpperCase(),
          orderId,
          status: decision.approved ? 'APPROVED' : 'DECLINED',
          message: decision.message,
          amount,
          currency: args.currency,
          cardHolderName: String(args.cardHolderName).trim(),
          cardBrand: rules.cardBrand(cardNumber),
          // Never store the full card number or CVV.
          maskedCardNumber: rules.maskCard(cardNumber),
          processedAt: new Date().toISOString(),
        });

        return {
          transactionId: txn.id,
          orderId: txn.orderId,
          status: txn.status,
          message: txn.message,
          amount: txn.amount.toFixed(2),
          currency: txn.currency,
          cardBrand: txn.cardBrand,
          maskedCardNumber: txn.maskedCardNumber,
          processedAt: txn.processedAt,
        };
      },

      async GetPaymentStatus(args, _cb, headers) {
        authenticate(headers);
        const txn = findTransaction(args.transactionId);
        const response = {
          transactionId: txn.id,
          orderId: txn.orderId,
          status: txn.status,
          amount: txn.amount.toFixed(2),
          currency: txn.currency,
          maskedCardNumber: txn.maskedCardNumber,
          processedAt: txn.processedAt,
        };
        if (txn.refundedAt) response.refundedAt = txn.refundedAt;
        return response;
      },

      async RefundPayment(args, _cb, headers) {
        authenticate(headers);
        const txn = findTransaction(args.transactionId);
        if (txn.status === 'REFUNDED') throw soapFault('ALREADY_REFUNDED', `Transaction ${txn.id} was already refunded`);
        if (txn.status !== 'APPROVED') throw soapFault('NOT_REFUNDABLE', `Only APPROVED transactions can be refunded (current: ${txn.status})`);

        const refundedAt = new Date().toISOString();
        const refundId = JsonStore.newId('RFD-').toUpperCase();
        store.update('transactions', txn.id, {
          status: 'REFUNDED',
          refundId,
          refundReason: String(args.reason || 'Not specified'),
          refundedAt,
        });

        return {
          refundId,
          transactionId: txn.id,
          status: 'REFUNDED',
          refundedAmount: txn.amount.toFixed(2),
          message: 'Refund processed successfully',
          refundedAt,
        };
      },

      async GetSettlementReport(args, _cb, headers) {
        authenticate(headers);
        const date = String(args.date || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw soapFault('INVALID_REQUEST', 'date must be in YYYY-MM-DD format');
        const currency = args.currency || 'LKR';

        const sameDay = (iso) => typeof iso === 'string' && iso.slice(0, 10) === date;
        const txns = store.find('transactions', (t) => t.currency === currency);
        // A refunded transaction was still approved on the day it was processed.
        const approved = txns.filter((t) => sameDay(t.processedAt) && ['APPROVED', 'REFUNDED'].includes(t.status));
        const declined = txns.filter((t) => sameDay(t.processedAt) && t.status === 'DECLINED');
        const refunded = txns.filter((t) => sameDay(t.refundedAt));
        const sum = (list) => list.reduce((total, t) => total + t.amount, 0);

        return {
          date,
          currency,
          approvedCount: approved.length,
          approvedAmount: sum(approved).toFixed(2),
          declinedCount: declined.length,
          refundedCount: refunded.length,
          refundedAmount: sum(refunded).toFixed(2),
          netAmount: (sum(approved) - sum(refunded)).toFixed(2),
          transactions: {
            transaction: txns
              .filter((t) => sameDay(t.processedAt) || sameDay(t.refundedAt))
              .map((t) => ({ transactionId: t.id, orderId: t.orderId, status: t.status, amount: t.amount.toFixed(2) })),
          },
        };
      },
    },
  },
};

const app = express();

app.get('/health', (req, res) => res.json({ status: 'UP', service: 'payment-service', protocol: 'SOAP 1.1' }));

// SOAP tester page (public/index.html) for sending hand-written envelopes.
const PUBLIC_DIR = path.join(__dirname, 'public');
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
} else {
  app.get('/', (req, res) => {
    res.type('html').send(`<h1>QuickBite Payment Gateway (SOAP)</h1>
      <p>WSDL: <a href="${SOAP_PATH}?wsdl">${SERVICE_URL}?wsdl</a></p>
      <p>Operations: ProcessPayment, GetPaymentStatus, RefundPayment, GetSettlementReport</p>`);
  });
}

app.listen(ports.payment, () => {
  const soapServer = soap.listen(app, SOAP_PATH, paymentService, wsdlXml);
  soapServer.log = (type, data) => {
    if (type === 'received' || type === 'replied') {
      console.log(`[payment] ${type === 'received' ? '<<< SOAP request' : '>>> SOAP response'}\n${data}\n`);
    }
  };

  console.log(`[payment] SOAP Payment Gateway listening on ${SERVICE_URL}`);
  console.log(`[payment] WSDL available at ${SERVICE_URL}?wsdl`);

  const registry = loadRegistryClient();
  if (!registry) {
    console.log('[payment] service discovery not added to the project yet; running without registering');
    return;
  }
  registry.registerWithRegistry({
    name: 'payment-service',
    url: SERVICE_URL,
    type: 'SOAP',
    description: 'Card payment gateway (SOAP 1.1, document/literal)',
    endpoints: [
      { operation: 'ProcessPayment', soapAction: 'http://quickbite.lk/payment/ProcessPayment' },
      { operation: 'GetPaymentStatus', soapAction: 'http://quickbite.lk/payment/GetPaymentStatus' },
      { operation: 'RefundPayment', soapAction: 'http://quickbite.lk/payment/RefundPayment' },
      { operation: 'GetSettlementReport', soapAction: 'http://quickbite.lk/payment/GetSettlementReport' },
      { wsdl: `${SERVICE_URL}?wsdl` },
    ],
  });
});
