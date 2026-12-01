module.exports = {
  name: 'menu',
  description: 'Menu management (nested resources, PUT vs PATCH)',
  requires: ['restaurants'],
  routes: [{ path: '/api', router: require('./routes') }],
  seed(db) {
    db.ensureCollection('menuItems', require('./seed'));
  },
};
