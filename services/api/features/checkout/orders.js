/**
 * Order helpers shared by checkout, tracking and payments.
 * setStatus() is the single place where an order changes status; it also
 * publishes 'order.status' so other features (e.g. notifications) can react.
 */
const db = require('../../db');
const events = require('../../../../shared/events');
const { HttpError } = require('../../../../shared/errors');

const CURRENCY = 'LKR';
const FINAL_STATUSES = ['DELIVERED', 'CANCELLED'];

function addHistory(order, status, note) {
  return [...(order.history || []), { status, at: new Date().toISOString(), note }];
}

/** Customers can only see their own orders; admins see all. Others get 404, not 403, to avoid leaking ids. */
function getOwnOrder(req, id = req.params.id) {
  const order = db.get('orders', id);
  if (!order || (req.user.role !== 'admin' && order.userId !== req.user.id)) throw new HttpError(404, 'Order not found');
  return order;
}

function setStatus(order, status, note, extraChanges = {}) {
  const changed = status !== order.status;
  const updated = db.update('orders', order.id, {
    ...extraChanges,
    status,
    history: changed || note ? addHistory(order, status, note) : order.history,
  });
  if (changed) events.emit('order.status', { order: updated, status, note });
  return updated;
}

/** Records a history entry without changing the status (e.g. "payment approved"). */
function addNote(order, label, note, extraChanges = {}) {
  return db.update('orders', order.id, { ...extraChanges, history: addHistory(order, label, note) });
}

module.exports = { CURRENCY, FINAL_STATUSES, addHistory, getOwnOrder, setStatus, addNote };
