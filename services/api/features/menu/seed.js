// [name, category, price (LKR), description, vegetarian]
const MENU = {
  'r-lanka-spice': [
    ['Chicken Rice & Curry', 'Mains', 950, 'Red rice with chicken curry, dhal, mallum and papadam.', false],
    ['Vegetable Rice & Curry', 'Mains', 750, 'Red rice with five vegetable curries and pol sambol.', true],
    ['Lamprais', 'Mains', 1450, 'Dutch Burgher speciality baked in banana leaf.', false],
    ['Fish Ambul Thiyal', 'Mains', 1250, 'Sour fish curry, southern style.', false],
    ['Faluda', 'Drinks', 450, 'Rose syrup, milk, basil seeds and ice cream.', true],
  ],
  'r-kottu-corner': [
    ['Chicken Kottu', 'Kottu', 1100, 'Chopped godamba roti with chicken, egg and vegetables.', false],
    ['Cheese Kottu', 'Kottu', 1350, 'Creamy cheese kottu with chicken.', false],
    ['Vegetable Kottu', 'Kottu', 850, 'Classic vegetable kottu with egg.', true],
    ['Devilled Chicken', 'Sides', 1200, 'Spicy stir-fried chicken with onions and capsicum.', false],
    ['Ginger Beer', 'Drinks', 250, 'Chilled Sri Lankan ginger beer.', true],
  ],
  'r-hopper-hut': [
    ['Egg Hopper (2 pcs)', 'Hoppers', 300, 'Crispy bowl-shaped hoppers with a fried egg.', true],
    ['Plain Hoppers (5 pcs)', 'Hoppers', 350, 'Served with lunu miris and pol sambol.', true],
    ['String Hoppers & Kiri Hodi', 'Mains', 550, '15 string hoppers with coconut milk gravy.', true],
    ['Chicken Curry (portion)', 'Curries', 650, 'Spicy Sri Lankan chicken curry.', false],
    ['Ceylon Milk Tea', 'Drinks', 200, 'Strong Ceylon tea with milk.', true],
  ],
  'r-colombo-pizza': [
    ['Chicken Curry Pizza', 'Pizza', 2400, 'Local chicken curry, onions and mozzarella.', false],
    ['Margherita', 'Pizza', 1900, 'Tomato, mozzarella and basil.', true],
    ['Seafood Pizza', 'Pizza', 2900, 'Prawns, cuttlefish and chilli flakes.', false],
    ['Garlic Bread', 'Sides', 650, 'Wood-fired garlic bread with herbs.', true],
  ],
  'r-dragon-wok': [
    ['Mixed Fried Rice', 'Rice & Noodles', 1300, 'Chicken, prawn and egg fried rice.', false],
    ['Vegetable Noodles', 'Rice & Noodles', 900, 'Stir-fried noodles with vegetables.', true],
    ['Hot Butter Cuttlefish', 'Starters', 1500, 'Crispy cuttlefish tossed in chilli butter.', false],
    ['Chop Suey', 'Mains', 1100, 'Mixed vegetables and chicken in thick gravy.', false],
  ],
  'r-sweet-island': [
    ['Watalappan', 'Desserts', 450, 'Jaggery and coconut custard pudding.', true],
    ['Curd & Treacle', 'Desserts', 550, 'Buffalo curd with kithul treacle.', true],
    ['Chocolate Biscuit Pudding', 'Desserts', 500, 'Layered Marie biscuit and chocolate.', true],
    ['Mango Lassi', 'Drinks', 600, 'Fresh mango blended with yoghurt.', true],
  ],
};

module.exports = () => Object.entries(MENU).flatMap(([restaurantId, items]) =>
  items.map(([name, category, price, description, vegetarian], index) => ({
    id: `${restaurantId.replace('r-', 'm-')}-${index + 1}`,
    restaurantId, name, category, price, description, vegetarian, available: true,
  })));
