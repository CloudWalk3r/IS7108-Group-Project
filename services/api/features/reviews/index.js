const { router, recomputeRating } = require('./routes');

// [restaurantId, reviewer, rating, comment]
const SAMPLE_REVIEWS = [
  ['r-lanka-spice', 'Dilani W.', 5, 'Best lamprais in Colombo, still hot on arrival.'],
  ['r-lanka-spice', 'Ruwan P.', 4, 'Generous rice and curry portions. Slightly spicy for the kids.'],
  ['r-kottu-corner', 'Shehan F.', 5, 'Cheese kottu is unreal. Perfect late-night order.'],
  ['r-kottu-corner', 'Amaya K.', 4, 'Tasty and quick, ginger beer was ice cold.'],
  ['r-hopper-hut', 'Nadeesha R.', 5, 'Egg hoppers were crispy even after delivery!'],
  ['r-hopper-hut', 'Isuru D.', 4, 'Great breakfast option, pol sambol was perfect.'],
  ['r-colombo-pizza', 'Kavinda S.', 4, 'Chicken curry pizza sounds odd but it works.'],
  ['r-colombo-pizza', 'Tharushi M.', 4, 'Good crust, delivery took a little longer.'],
  ['r-dragon-wok', 'Chamara L.', 4, 'Hot butter cuttlefish is a must.'],
  ['r-dragon-wok', 'Oshadi J.', 5, 'Fried rice portion feeds two people easily.'],
  ['r-sweet-island', 'Hiruni B.', 5, 'Watalappan just like my grandmother makes.'],
  ['r-sweet-island', 'Malith G.', 5, 'Curd and treacle was fresh and creamy.'],
];

module.exports = {
  name: 'reviews',
  description: 'Restaurant reviews and ratings (nested REST resources, pagination)',
  requires: ['restaurants', 'checkout'],
  routes: [{ path: '/api', router }],
  seed(db) {
    const seeded = db.ensureCollection('reviews', () => SAMPLE_REVIEWS.map(([restaurantId, userName, rating, comment], i) => ({
      id: `rv-seed-${i + 1}`, restaurantId, userId: `u-seed-${i + 1}`, userName, orderId: null, rating, comment,
    })));
    if (seeded) for (const restaurant of db.all('restaurants')) recomputeRating(restaurant.id);
  },
};
