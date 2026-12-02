module.exports = {
  name: 'checkout',
  description: 'Order placement and order history',
  requires: ['restaurants', 'menu', 'delivery', 'promotions'],
  routes: [{ path: '/api/orders', router: require('./routes') }],
};
