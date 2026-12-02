/**
 *   POST   /api/promotions/validate   { code, subtotal } -> discount (logged-in users)
 *   GET    /api/promotions            list (admin)
 *   POST   /api/promotions            create (admin)  -> 201
 *   PUT    /api/promotions/:id        replace (admin)
 *   PATCH  /api/promotions/:id        partial update, e.g. { "active": false } (admin)
 *   DELETE /api/promotions/:id        delete (admin)  -> 204
 */
const express = require('express');
const db = require('../../db');
const { validate } = require('../../../../shared/validate');
const { HttpError } = require('../../../../shared/errors');
const { requireAuth, requireRole } = require('../auth/security');
const { normaliseCode, checkPromotion } = require('./promotions');

const router = express.Router();
const adminOnly = [requireAuth, requireRole('admin')];

const promotionSchema = {
  code: { type: 'string', required: true, min: 3, max: 20, pattern: /^[A-Za-z0-9]+$/, patternMessage: 'code must be letters and digits only' },
  description: { type: 'string', required: true, max: 120 },
  type: { type: 'string', required: true, enum: ['PERCENT', 'FLAT'] },
  value: { type: 'number', required: true, min: 1, max: 100000 },
  minSubtotal: { type: 'number', min: 0, max: 1000000 },
  maxDiscount: { type: 'number', min: 0, max: 100000 },
  usageLimit: { type: 'integer', min: 1, max: 100000 },
  expiresAt: { type: 'string', pattern: /^\d{4}-\d{2}-\d{2}$/, patternMessage: 'expiresAt must be YYYY-MM-DD' },
  active: { type: 'boolean' },
};

function checkRules(promotion) {
  if (promotion.type === 'PERCENT' && promotion.value > 100) {
    throw new HttpError(400, 'Validation failed', [{ field: 'value', message: 'A percentage discount cannot exceed 100' }]);
  }
}

function ensureUniqueCode(code, ignoreId) {
  if (db.findOne('promotions', (p) => p.code === code && p.id !== ignoreId)) throw new HttpError(409, `Promo code ${code} already exists`);
}

function getOr404(id) {
  const promotion = db.get('promotions', id);
  if (!promotion) throw new HttpError(404, 'Promotion not found');
  return promotion;
}

router.post('/validate', requireAuth, (req, res) => {
  const body = validate(req.body, {
    code: { type: 'string', required: true, max: 20 },
    subtotal: { type: 'number', required: true, min: 0 },
  });
  const { promotion, discount } = checkPromotion(body.code, body.subtotal);
  res.json({ valid: true, discount, promotion: { code: promotion.code, description: promotion.description } });
});

router.get('/', adminOnly, (req, res) => {
  const promotions = db.all('promotions').sort((a, b) => a.code.localeCompare(b.code));
  res.json({ count: promotions.length, promotions });
});

router.post('/', adminOnly, (req, res) => {
  const body = validate(req.body, promotionSchema);
  body.code = normaliseCode(body.code);
  checkRules(body);
  ensureUniqueCode(body.code);
  const promotion = db.insert('promotions', { active: true, minSubtotal: 0, usedCount: 0, ...body }, 'p-');
  res.status(201).location(`/api/promotions/${promotion.id}`).json({ promotion });
});

router.put('/:id', adminOnly, (req, res) => {
  const existing = getOr404(req.params.id);
  const body = validate(req.body, promotionSchema);
  body.code = normaliseCode(body.code);
  checkRules(body);
  ensureUniqueCode(body.code, existing.id);
  const promotion = db.update('promotions', existing.id, {
    active: true, minSubtotal: 0, maxDiscount: null, usageLimit: null, expiresAt: null, ...body,
  });
  res.json({ promotion });
});

router.patch('/:id', adminOnly, (req, res) => {
  const existing = getOr404(req.params.id);
  const changes = validate(req.body, promotionSchema, { partial: true });
  if (!Object.keys(changes).length) throw new HttpError(400, 'Send at least one field to update');
  if (changes.code) {
    changes.code = normaliseCode(changes.code);
    ensureUniqueCode(changes.code, existing.id);
  }
  checkRules({ ...existing, ...changes });
  res.json({ promotion: db.update('promotions', existing.id, changes) });
});

router.delete('/:id', adminOnly, (req, res) => {
  getOr404(req.params.id);
  db.remove('promotions', req.params.id);
  res.status(204).end();
});

module.exports = router;
