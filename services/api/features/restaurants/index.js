module.exports = {
  name: 'restaurants',
  description: 'Restaurant catalogue (REST CRUD, search and filters)',
  routes: [{ path: '/api/restaurants', router: require('./routes') }],
  seed(db) {
    db.ensureCollection('restaurants', require('./seed'));
  },
};
