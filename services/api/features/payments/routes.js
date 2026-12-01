/**
 *   POST  /api/orders/:id/payment   pay through the SOAP gateway (ProcessPayment), then book delivery (REST)
 *   GET   /api/orders/:id/payment   live status from the gateway (GetPaymentStatus)
 *   PATCH /api/orders/:id           { "status": "CANCELLED" } cancel delivery (REST) + refund (RefundPayment)
 */
const express = require('express');
const db = require('../../db');
const { urls } = require('../../../../shared/config');
const { validate } = require('../../../../shared/validate');
const { HttpError } = require('../../../../shared/errors');
const { requireAuth } = require('../auth/security');
const { getOwnOrder, setStatus, addNote } = require('../checkout/orders');
const delivery = require('../delivery/deliveryClient');
const payment = require('./paymentClient');

const router = express.Router();
router.use(requireAuth);

const FAULT_TO_HTTP = {
  INVALID_REQUEST: 400,
  INVALID_AMOUNT: 400,
  UNSUPPORTED_CURRENCY: 400,
  INVALID_CARD: 400,
  INVALID_CVV: 400,
  INVALID_EXPIRY: 400,
  CARD_EXPIRED: 400,
  DUPLICATE_PAYMENT: 409,
  TRANSACTION_NOT_FOUND: 404,
  ALREADY_REFUNDED: 409,
  NOT_REFUNDABLE: 409,
};

function toHttpError(err) {
  if (err instanceof payment.PaymentFaultError) {
    return new HttpError(FAULT_TO_HTTP[err.code] || 502, err.message, [{ field: 'payment', code: err.code, message: err.message }]);
  }
  return err;
}

async function soapCall(fn) {
  try {
    return await fn();
  } catch (err) {
    throw toHttpError(err);
  }
}

router.post('/:id/payment', async (req, res) => {
  const order = getOwnOrder(req);
  if (!['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(order.status)) {
    throw new HttpError(409, `Order is ${order.status}; it cannot be paid again`);
  }

  // Format checks only; card validity (Luhn, expiry) is the gateway's job and comes back as a SOAP Fault.
  const card = validate(req.body, {
    cardHolderName: { type: 'string', required: true, min: 2, max: 80 },
    cardNumber: { type: 'string', required: true, pattern: /^[\d\s-]{12,23}$/, patternMessage: 'cardNumber must contain 12-19 digits' },
    expiryMonth: { type: 'integer', required: true, min: 1, max: 12 },
    expiryYear: { type: 'integer', required: true, min: 2000, max: 2100 },
    cvv: { type: 'string', required: true, pattern: /^\d{3,4}$/, patternMessage: 'cvv must be 3 or 4 digits' },
  });

  // SOAP call: ProcessPayment
  const result = await soapCall(() => payment.processPayment({
    orderId: order.id,
    amount: order.total.toFixed(2),
    currency: order.currency,
    ...card,
  }));

  const paymentInfo = {
    transactionId: result.transactionId,
    status: result.status,
    message: result.message,
    cardBrand: result.cardBrand,
    maskedCardNumber: result.maskedCardNumber,
    processedAt: new Date(result.processedAt).toISOString(),
  };

  if (result.status !== 'APPROVED') {
    const failed = setStatus(order, 'PAYMENT_FAILED', `Payment declined: ${result.message}`, { payment: paymentInfo });
    return res.status(402).json({ error: `Payment declined: ${result.message}`, order: failed });
  }

  let paid = addNote(order, 'PAID', `Payment approved (${paymentInfo.transactionId})`, { payment: paymentInfo });

  try {
    // REST call: book a rider. The Delivery Service will push status changes to our webhook.
    const job = await delivery.createDelivery({
      orderId: paid.id,
      restaurantName: paid.restaurantName,
      pickup: db.get('restaurants', paid.restaurantId).location,
      zoneId: paid.zone.id,
      customerName: paid.customerName,
      customerPhone: paid.customerPhone,
      address: paid.address,
      callbackUrl: `${urls.api}/api/webhooks/delivery`,
    });
    paid = setStatus(paid, 'CONFIRMED', `Rider ${job.rider.name} assigned`, {
      delivery: { id: job.id, rider: job.rider, etaMinutes: job.etaMinutes, status: job.status, progress: job.progress },
    });
    return res.json({ order: paid });
  } catch (err) {
    // Compensation: delivery could not be booked, so give the money back (SOAP RefundPayment).
    let note = `Delivery could not be booked (${err.message}).`;
    try {
      const refund = await payment.refundPayment(paymentInfo.transactionId, 'Delivery unavailable');
      paymentInfo.status = 'REFUNDED';
      paymentInfo.refundId = refund.refundId;
      note += ' Payment refunded automatically.';
    } catch {
      note += ' Automatic refund failed; staff have been notified.';
    }
    paid = setStatus(paid, 'CANCELLED', note, { payment: paymentInfo });
    return res.status(502).json({ error: note, order: paid });
  }
});

router.get('/:id/payment', async (req, res) => {
  const order = getOwnOrder(req);
  if (!order.payment) throw new HttpError(404, 'This order has no payment yet');
  const status = await soapCall(() => payment.getPaymentStatus(order.payment.transactionId));
  res.json({ payment: status });
});

router.patch('/:id', async (req, res) => {
  const body = validate(req.body, {
    status: { type: 'string', required: true, enum: ['CANCELLED'] },
    reason: { type: 'string', max: 200 },
  });
  let order = getOwnOrder(req);
  if (['DELIVERED', 'CANCELLED'].includes(order.status)) throw new HttpError(409, `Order is already ${order.status}`);

  const reason = body.reason || `Cancelled by ${req.user.role}`;
  const notes = [reason];

  if (order.delivery) {
    // The Delivery Service refuses (409) once the rider has picked the order up.
    await delivery.cancelDelivery(order.delivery.id);
    order = db.update('orders', order.id, { delivery: { ...order.delivery, status: 'CANCELLED' } });
    notes.push('delivery cancelled');
  }

  if (order.payment && order.payment.status === 'APPROVED') {
    const refund = await soapCall(() => payment.refundPayment(order.payment.transactionId, reason));
    order = db.update('orders', order.id, { payment: { ...order.payment, status: 'REFUNDED', refundId: refund.refundId } });
    notes.push(`refunded (${refund.refundId})`);
  }

  res.json({ order: setStatus(order, 'CANCELLED', notes.join('; ')) });
});

module.exports = router;
