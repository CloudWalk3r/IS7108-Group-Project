/** Promo code rules shared by the promotions API and checkout. */
const db = require('../../db');
const { HttpError } = require('../../../../shared/errors');

function normaliseCode(code) {
  return String(code || '').trim().toUpperCase();
}

function calculateDiscount(promotion, subtotal) {
  let discount = promotion.type === 'PERCENT' ? (subtotal * promotion.value) / 100 : promotion.value;
  if (promotion.maxDiscount) discount = Math.min(discount, promotion.maxDiscount);
  return Math.round(Math.min(discount, subtotal));
}

/** Returns { promotion, discount } or throws a 400/404 explaining why the code cannot be used. */
function checkPromotion(code, subtotal) {
  const normalised = normaliseCode(code);
  const promotion = db.findOne('promotions', (p) => p.code === normalised);
  const reject = (status, message) => {
    throw new HttpError(status, message, [{ field: 'promoCode', message }]);
  };

  if (!promotion) reject(404, `Promo code ${normalised} does not exist`);
  if (!promotion.active) reject(400, `Promo code ${normalised} is not active`);
  if (promotion.expiresAt && new Date(`${promotion.expiresAt}T23:59:59`) < new Date()) reject(400, `Promo code ${normalised} expired on ${promotion.expiresAt}`);
  if (promotion.usageLimit && promotion.usedCount >= promotion.usageLimit) reject(400, `Promo code ${normalised} has been fully used`);
  if (subtotal < (promotion.minSubtotal || 0)) reject(400, `Promo code ${normalised} needs a subtotal of at least LKR ${promotion.minSubtotal}`);

  return { promotion, discount: calculateDiscount(promotion, subtotal) };
}

function recordUse(promotionId) {
  const promotion = db.get('promotions', promotionId);
  if (promotion) db.update('promotions', promotionId, { usedCount: (promotion.usedCount || 0) + 1 });
}

module.exports = { normaliseCode, calculateDiscount, checkPromotion, recordUse };
