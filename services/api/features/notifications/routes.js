/**
 *   GET    /api/notifications        latest notifications + unread count
 *   PATCH  /api/notifications/:id    { "read": true }  mark one as read
 *   PATCH  /api/notifications        { "read": true }  mark all as read
 *   DELETE /api/notifications/:id    remove one       -> 204
 */
const express = require('express');
const db = require('../../db');
const { validate } = require('../../../../shared/validate');
const { HttpError } = require('../../../../shared/errors');
const { requireAuth } = require('../auth/security');

const router = express.Router();
router.use(requireAuth);

function mine(req) {
  return db.find('notifications', (n) => n.userId === req.user.id);
}

function getOwn(req) {
  const notification = db.get('notifications', req.params.id);
  if (!notification || notification.userId !== req.user.id) throw new HttpError(404, 'Notification not found');
  return notification;
}

router.get('/', (req, res) => {
  const all = mine(req).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ unread: all.filter((n) => !n.read).length, notifications: all.slice(0, 20) });
});

router.patch('/', (req, res) => {
  validate(req.body, { read: { type: 'boolean', required: true } });
  const unread = mine(req).filter((n) => n.read !== req.body.read);
  for (const n of unread) db.update('notifications', n.id, { read: req.body.read });
  res.json({ updated: unread.length, unread: mine(req).filter((n) => !n.read).length });
});

router.patch('/:id', (req, res) => {
  const body = validate(req.body, { read: { type: 'boolean', required: true } });
  res.json({ notification: db.update('notifications', getOwn(req).id, body) });
});

router.delete('/:id', (req, res) => {
  db.remove('notifications', getOwn(req).id);
  res.status(204).end();
});

module.exports = router;
