/**
 *   GET    /api/restaurants/:restaurantId/menu   menu (?category=&vegetarian=true)
 *   POST   /api/restaurants/:restaurantId/menu   add item (admin)        -> 201
 *   GET    /api/menu-items/:id                   one item
 *   PUT    /api/menu-items/:id                   replace all fields (admin)
 *   PATCH  /api/menu-items/:id                   update some fields, e.g. { "available": false } (admin)
 *   DELETE /api/menu-items/:id                   delete (admin)          -> 204
 */
const express = require('express');
const db = require('../../db');
const { validate } = require('../../../../shared/validate');
const { HttpError } = require('../../../../shared/errors');
const { requireAuth, requireRole } = require('../auth/security');

const router = express.Router();
const adminOnly = [requireAuth, requireRole('admin')];

const menuItemSchema = {
  name: { type: 'string', required: true, min: 2, max: 80 },
  category: { type: 'string', required: true, min: 2, max: 40 },
  price: { type: 'number', required: true, min: 1, max: 100000 },
  description: { type: 'string', max: 300 },
  vegetarian: { type: 'boolean' },
  available: { type: 'boolean' },
};

function getItemOr404(id) {
  const item = db.get('menuItems', id);
  if (!item) throw new HttpError(404, 'Menu item not found');
  return item;
}

function requireRestaurant(id) {
  if (!db.get('restaurants', id)) throw new HttpError(404, 'Restaurant not found');
}

router.get('/restaurants/:restaurantId/menu', (req, res) => {
  requireRestaurant(req.params.restaurantId);
  let items = db.find('menuItems', (m) => m.restaurantId === req.params.restaurantId);
  if (req.query.category) items = items.filter((m) => m.category === req.query.category);
  if (req.query.vegetarian === 'true') items = items.filter((m) => m.vegetarian);
  res.json({ count: items.length, menu: items });
});

router.post('/restaurants/:restaurantId/menu', adminOnly, (req, res) => {
  requireRestaurant(req.params.restaurantId);
  const body = validate(req.body, menuItemSchema);
  const item = db.insert('menuItems', {
    restaurantId: req.params.restaurantId,
    description: '',
    vegetarian: false,
    available: true,
    ...body,
  }, 'm-');
  res.status(201).location(`/api/menu-items/${item.id}`).json({ item });
});

router.get('/menu-items/:id', (req, res) => {
  res.json({ item: getItemOr404(req.params.id) });
});

router.put('/menu-items/:id', adminOnly, (req, res) => {
  const existing = getItemOr404(req.params.id);
  const body = validate(req.body, menuItemSchema);
  const item = db.update('menuItems', existing.id, { description: '', vegetarian: false, available: true, ...body });
  res.json({ item });
});

router.patch('/menu-items/:id', adminOnly, (req, res) => {
  const existing = getItemOr404(req.params.id);
  const changes = validate(req.body, menuItemSchema, { partial: true });
  if (!Object.keys(changes).length) throw new HttpError(400, 'Send at least one field to update');
  const item = db.update('menuItems', existing.id, changes);
  res.json({ item });
});

router.delete('/menu-items/:id', adminOnly, (req, res) => {
  getItemOr404(req.params.id);
  db.remove('menuItems', req.params.id);
  res.status(204).end();
});

module.exports = router;
