const { hashPassword } = require('./security');

module.exports = {
  name: 'auth',
  description: 'Accounts, login (JWT) and profiles',
  routes: [{ path: '/api/auth', router: require('./routes') }],
  seed(db) {
    db.ensureCollection('users', () => [
      { id: 'u-admin', name: 'QuickBite Admin', email: 'admin@quickbite.lk', phone: '+94 77 000 0001', role: 'admin', passwordHash: hashPassword('Admin@123') },
      { id: 'u-customer', name: 'Demo Customer', email: 'customer@quickbite.lk', phone: '+94 77 000 0002', role: 'customer', passwordHash: hashPassword('Customer@123') },
      { id: 'u-rider', name: 'Kasun Perera', email: 'rider@quickbite.lk', phone: '+94 77 123 4567', role: 'rider', passwordHash: hashPassword('Rider@123') },
    ]);
  },
};
