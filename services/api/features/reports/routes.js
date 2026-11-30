/**
 * Admin reports. The same data is returned as JSON, XML or CSV depending on
 * the Accept header (content negotiation). ?format=json|xml|csv overrides it
 * for plain download links.
 *
 *   GET /api/reports/sales?from=YYYY-MM-DD&to=YYYY-MM-DD
 *   GET /api/reports/reconciliation?date=YYYY-MM-DD   our orders vs the SOAP gateway's settlement
 */
const express = require('express');
const db = require('../../db');
const { HttpError } = require('../../../../shared/errors');
const { requireAuth, requireRole } = require('../auth/security');
const payment = require('../payments/paymentClient');
const { toXml, toCsv } = require('./formatters');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

const FORMAT_TO_TYPE = { json: 'application/json', xml: 'application/xml', csv: 'text/csv' };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const money = (n) => Math.round(n * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);

function parseDate(value, fallback, field) {
  if (value === undefined || value === '') return fallback;
  if (!DATE.test(value)) throw new HttpError(400, 'Validation failed', [{ field, message: `${field} must be YYYY-MM-DD` }]);
  return value;
}

/** Sends `data` in the format the client asked for. */
function negotiate(req, res, { rootName, data, csvRows, csvColumns, fileName }) {
  if (req.query.format) {
    const type = FORMAT_TO_TYPE[req.query.format];
    if (!type) throw new HttpError(400, 'format must be json, xml or csv');
    req.headers.accept = type;
  }
  const attach = (ext) => {
    if (req.query.download === 'true') res.attachment(`${fileName}.${ext}`);
  };
  res.vary('Accept');
  res.format({
    'application/json': () => {
      attach('json');
      res.json(data);
    },
    'application/xml': () => {
      attach('xml');
      res.type('application/xml').send(toXml(rootName, data));
    },
    'text/csv': () => {
      attach('csv');
      res.type('text/csv').send(toCsv(csvRows, csvColumns));
    },
    default: () => {
      throw new HttpError(406, 'Not Acceptable: supported types are application/json, application/xml and text/csv');
    },
  });
}

function wasPaid(order) {
  return order.payment && ['APPROVED', 'REFUNDED'].includes(order.payment.status);
}

router.get('/sales', (req, res) => {
  const to = parseDate(req.query.to, today(), 'to');
  const from = parseDate(req.query.from, new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10), 'from');
  if (from > to) throw new HttpError(400, 'from must be on or before to');

  const inRange = db.find('orders', (o) => {
    const day = o.createdAt.slice(0, 10);
    return day >= from && day <= to;
  });
  const paid = inRange.filter((o) => wasPaid(o) && o.payment.status === 'APPROVED');
  const refunded = inRange.filter((o) => wasPaid(o) && o.payment.status === 'REFUNDED');

  const group = (keyFn, labelFn) => {
    const map = new Map();
    for (const o of paid) {
      const key = keyFn(o);
      const row = map.get(key) || { key, label: labelFn(o), orders: 0, revenue: 0 };
      row.orders += 1;
      row.revenue = money(row.revenue + o.total);
      map.set(key, row);
    }
    return [...map.values()];
  };

  const grossSales = money(paid.reduce((s, o) => s + o.total, 0));
  const data = {
    period: { from, to },
    currency: 'LKR',
    summary: {
      ordersPlaced: inRange.length,
      ordersPaid: paid.length,
      ordersRefunded: refunded.length,
      grossSales,
      discounts: money(paid.reduce((s, o) => s + (o.discount || 0), 0)),
      deliveryFees: money(paid.reduce((s, o) => s + o.deliveryFee, 0)),
      refundedAmount: money(refunded.reduce((s, o) => s + o.total, 0)),
      averageOrderValue: paid.length ? money(grossSales / paid.length) : 0,
    },
    byRestaurant: group((o) => o.restaurantId, (o) => o.restaurantName)
      .map(({ key, label, orders, revenue }) => ({ restaurantId: key, restaurantName: label, orders, revenue }))
      .sort((a, b) => b.revenue - a.revenue),
    byDay: group((o) => o.createdAt.slice(0, 10), (o) => o.createdAt.slice(0, 10))
      .map(({ key, orders, revenue }) => ({ date: key, orders, revenue }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    orders: [...paid, ...refunded].map((o) => ({
      orderId: o.id,
      date: o.createdAt.slice(0, 10),
      restaurant: o.restaurantName,
      customer: o.customerName,
      status: o.status,
      payment: o.payment.status,
      subtotal: o.subtotal,
      discount: o.discount || 0,
      deliveryFee: o.deliveryFee,
      total: o.total,
      transactionId: o.payment.transactionId,
    })),
  };

  negotiate(req, res, {
    rootName: 'salesReport',
    data,
    fileName: `sales-${from}-to-${to}`,
    csvRows: data.orders,
    csvColumns: [
      { key: 'orderId', label: 'Order ID' }, { key: 'date', label: 'Date' }, { key: 'restaurant', label: 'Restaurant' },
      { key: 'customer', label: 'Customer' }, { key: 'status', label: 'Order status' }, { key: 'payment', label: 'Payment' },
      { key: 'subtotal', label: 'Subtotal' }, { key: 'discount', label: 'Discount' }, { key: 'deliveryFee', label: 'Delivery fee' },
      { key: 'total', label: 'Total' }, { key: 'transactionId', label: 'Transaction ID' },
    ],
  });
});

router.get('/reconciliation', async (req, res) => {
  const date = parseDate(req.query.date, today(), 'date');

  let settlement;
  try {
    // SOAP call: GetSettlementReport
    settlement = await payment.getSettlementReport(date, 'LKR');
  } catch (err) {
    if (err instanceof payment.PaymentFaultError) throw new HttpError(502, `Gateway rejected the request: ${err.message}`);
    throw err;
  }

  const sameDay = (iso) => typeof iso === 'string' && iso.slice(0, 10) === date;
  const ourPaid = db.find('orders', (o) => wasPaid(o) && sameDay(o.payment.processedAt));
  const ourByTxn = new Map(ourPaid.map((o) => [o.payment.transactionId, o]));
  const gatewayApproved = settlement.transactions.filter((t) => ['APPROVED', 'REFUNDED'].includes(t.status));

  const differences = [];
  for (const txn of gatewayApproved) {
    const order = ourByTxn.get(txn.transactionId);
    if (!order) {
      differences.push({ transactionId: txn.transactionId, orderId: txn.orderId, issue: 'Charged by the gateway but no matching QuickBite order' });
    } else if (money(Number(txn.amount)) !== money(order.total)) {
      differences.push({ transactionId: txn.transactionId, orderId: order.id, issue: `Amount differs: gateway ${txn.amount}, order ${order.total}` });
    } else if (txn.status !== order.payment.status) {
      differences.push({ transactionId: txn.transactionId, orderId: order.id, issue: `Status differs: gateway ${txn.status}, order ${order.payment.status}` });
    }
  }
  const gatewayIds = new Set(gatewayApproved.map((t) => t.transactionId));
  for (const order of ourPaid) {
    if (!gatewayIds.has(order.payment.transactionId)) {
      differences.push({ transactionId: order.payment.transactionId, orderId: order.id, issue: 'Order marked paid but missing from the gateway settlement' });
    }
  }

  const ourRefunded = db.find('orders', (o) => o.payment && o.payment.status === 'REFUNDED' && sameDay(o.updatedAt));
  const data = {
    date,
    currency: 'LKR',
    gateway: {
      approvedCount: Number(settlement.approvedCount),
      approvedAmount: Number(settlement.approvedAmount),
      declinedCount: Number(settlement.declinedCount),
      refundedCount: Number(settlement.refundedCount),
      refundedAmount: Number(settlement.refundedAmount),
      netAmount: Number(settlement.netAmount),
    },
    quickbite: {
      paidCount: ourPaid.length,
      paidAmount: money(ourPaid.reduce((s, o) => s + o.total, 0)),
      refundedCount: ourRefunded.length,
    },
    matched: differences.length === 0,
    differences,
  };

  negotiate(req, res, {
    rootName: 'reconciliationReport',
    data,
    fileName: `reconciliation-${date}`,
    csvRows: differences,
    csvColumns: [{ key: 'transactionId', label: 'Transaction ID' }, { key: 'orderId', label: 'Order ID' }, { key: 'issue', label: 'Issue' }],
  });
});

module.exports = router;
