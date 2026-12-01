/**
 *   GET    /api/restaurants?search=&cuisine=   list / search
 *   GET    /api/restaurants/:id                restaurant + its menu
 *   POST   /api/restaurants                    create (admin)      -> 201 + Location
 *   PUT    /api/restaurants/:id                replace (admin)
 *   DELETE /api/restaurants/:id                delete (admin)      -> 204
 */
const express = require('express');
const db = require('../../db');
const { validate } = require('../../../../shared/validate');
const { HttpError } = require('../../../../shared/errors');
const { requireAuth, requireRole } = require('../auth/security');

const router = express.Router();
const adminOnly = [requireAuth, requireRole('admin')];

const restaurantSchema = {
  name: { type: 'string', required: true, min: 2, max: 80 },
  cuisine: { type: 'string', required: true, min: 2, max: 40 },
  description: { type: 'string', required: true, max: 300 },
  address: { type: 'string', required: true, max: 150 },
  phone: { type: 'string', required: true, pattern: /^\+?[0-9 ]{9,15}$/, patternMessage: 'phone must be 9-15 digits' },
  icon: { type: 'string', max: 8 },
  openingHours: { type: 'string', max: 40 },
  // Restricted to Sri Lanka's bounding box.
  lat: { type: 'number', required: true, min: 5.9, max: 9.9 },
  lng: { type: 'number', required: true, min: 79.5, max: 81.9 },
};

function toRestaurant(body) {
  const { lat, lng, ...rest } = body;
  return { ...rest, location: { lat, lng } };
}

function getOr404(id) {
  const restaurant = db.get('restaurants', id);
  if (!restaurant) throw new HttpError(404, 'Restaurant not found');
  return restaurant;
}

router.get('/', (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const cuisine = String(req.query.cuisine || '').trim().toLowerCase();

  let list = db.all('restaurants');
  if (cuisine) list = list.filter((r) => r.cuisine.toLowerCase() === cuisine);
  if (search) {
    // Also match restaurants that serve a dish with that name.
    const matchingMenu = new Set(
      db.find('menuItems', (m) => m.name.toLowerCase().includes(search)).map((m) => m.restaurantId),
    );
    list = list.filter((r) => r.name.toLowerCase().includes(search) || r.cuisine.toLowerCase().includes(search) || matchingMenu.has(r.id));
  }

  const cuisines = [...new Set(db.all('restaurants').map((r) => r.cuisine))].sort();
  res.json({ count: list.length, cuisines, restaurants: list });
});

router.get('/:id', (req, res) => {
  const restaurant = getOr404(req.params.id);
  const menu = db.find('menuItems', (m) => m.restaurantId === restaurant.id);
  res.json({ restaurant, menu });
});

router.post('/', adminOnly, (req, res) => {
  const body = validate(req.body, restaurantSchema);
  const restaurant = db.insert('restaurants', { icon: '🍽️', rating: 0, reviewCount: 0, ...toRestaurant(body) }, 'r-');
  res.status(201).location(`/api/restaurants/${restaurant.id}`).json({ restaurant });
});

router.put('/:id', adminOnly, (req, res) => {
  const existing = getOr404(req.params.id);
  const body = validate(req.body, restaurantSchema);
  const restaurant = db.update('restaurants', existing.id, toRestaurant(body));
  res.json({ restaurant });
});

router.delete('/:id', adminOnly, (req, res) => {
  const restaurant = getOr404(req.params.id);
  const finished = ['DELIVERED', 'CANCELLED', 'PAYMENT_FAILED'];
  const activeOrders = db.find('orders', (o) => o.restaurantId === restaurant.id && !finished.includes(o.status));
  if (activeOrders.length) throw new HttpError(409, `Restaurant has ${activeOrders.length} active order(s) and cannot be deleted`);

  for (const item of db.find('menuItems', (m) => m.restaurantId === restaurant.id)) db.remove('menuItems', item.id);
  db.remove('restaurants', restaurant.id);
  res.status(204).end();
});

module.exports = router;
