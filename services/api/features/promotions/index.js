module.exports = {
  name: 'promotions',
  description: 'Promo codes (admin CRUD + validation endpoint)',
  routes: [{ path: '/api/promotions', router: require('./routes') }],
  seed(db) {
    db.ensureCollection('promotions', () => [
      { id: 'p-welcome10', code: 'WELCOME10', description: '10% off your order (max LKR 500)', type: 'PERCENT', value: 10, minSubtotal: 1000, maxDiscount: 500, usageLimit: null, expiresAt: null, active: true, usedCount: 0 },
      { id: 'p-kottu200', code: 'KOTTU200', description: 'LKR 200 off orders above LKR 1,500', type: 'FLAT', value: 200, minSubtotal: 1500, maxDiscount: null, usageLimit: 100, expiresAt: null, active: true, usedCount: 0 },
      { id: 'p-avurudu25', code: 'AVURUDU25', description: 'Avurudu special: 25% off (expired)', type: 'PERCENT', value: 25, minSubtotal: 0, maxDiscount: 1000, usageLimit: null, expiresAt: '2026-04-30', active: true, usedCount: 0 },
    ]);
  },
};
