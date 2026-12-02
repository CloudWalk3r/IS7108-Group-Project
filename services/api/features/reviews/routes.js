/**
 *   GET    /api/restaurants/:id/reviews?page=1&limit=5   paginated reviews + average
 *   POST   /api/restaurants/:id/reviews                  { rating, comment } -> 201 (needs a delivered order)
 *   DELETE /api/reviews/:id                              own review (or admin) -> 204
 */
const express = require('express');
const db = require('../../db');
const { validate } = require('../../../../shared/validate');
const { HttpError } = require('../../../../shared/errors');
const { requireAuth } = require('../auth/security');

const router = express.Router();

/** Recalculates the restaurant's average rating from its reviews. */
function recomputeRating(restaurantId) {
  const reviews = db.find('reviews', (r) => r.restaurantId === restaurantId);
  const average = reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
  db.update('restaurants', restaurantId, { rating: Math.round(average * 10) / 10, reviewCount: reviews.length });
}

function requireRestaurant(id) {
  const restaurant = db.get('restaurants', id);
  if (!restaurant) throw new HttpError(404, 'Restaurant not found');
  return restaurant;
}

router.get('/restaurants/:id/reviews', (req, res) => {
  const restaurant = requireRestaurant(req.params.id);
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(20, Math.max(1, Number.parseInt(req.query.limit, 10) || 5));

  const all = db.find('reviews', (r) => r.restaurantId === restaurant.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const totalPages = Math.max(1, Math.ceil(all.length / limit));
  res.json({
    page,
    limit,
    total: all.length,
    totalPages,
    averageRating: restaurant.rating,
    reviews: all.slice((page - 1) * limit, page * limit),
  });
});

router.post('/restaurants/:id/reviews', requireAuth, (req, res) => {
  const restaurant = requireRestaurant(req.params.id);
  const body = validate(req.body, {
    rating: { type: 'integer', required: true, min: 1, max: 5 },
    comment: { type: 'string', required: true, min: 3, max: 500 },
  });

  // Only customers who actually received an order from this restaurant may review it.
  const deliveredOrder = db.findOne('orders', (o) => o.userId === req.user.id && o.restaurantId === restaurant.id && o.status === 'DELIVERED');
  if (!deliveredOrder) throw new HttpError(403, 'You can review a restaurant after one of your orders from it has been delivered');

  if (db.findOne('reviews', (r) => r.userId === req.user.id && r.restaurantId === restaurant.id)) {
    throw new HttpError(409, 'You have already reviewed this restaurant');
  }

  const review = db.insert('reviews', {
    restaurantId: restaurant.id,
    userId: req.user.id,
    userName: req.user.name,
    orderId: deliveredOrder.id,
    rating: body.rating,
    comment: body.comment,
  }, 'rv-');
  recomputeRating(restaurant.id);
  res.status(201).location(`/api/reviews/${review.id}`).json({ review });
});

router.delete('/reviews/:id', requireAuth, (req, res) => {
  const review = db.get('reviews', req.params.id);
  if (!review) throw new HttpError(404, 'Review not found');
  if (review.userId !== req.user.id && req.user.role !== 'admin') throw new HttpError(403, 'You can only delete your own reviews');
  db.remove('reviews', review.id);
  recomputeRating(review.restaurantId);
  res.status(204).end();
});

module.exports = { router, recomputeRating };
