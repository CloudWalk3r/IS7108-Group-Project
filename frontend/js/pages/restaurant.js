let restaurant = null;
let menu = [];
let canOrder = false;

function renderCartSummary() {
  const cart = Cart.get();
  const box = document.getElementById('cart-summary');
  if (!cart.items.length) {
    box.innerHTML = '<h3>Your cart</h3><p class="muted small">Add dishes to start an order.</p>';
    return;
  }
  box.innerHTML = `
    <h3>Your cart</h3>
    <div class="small muted">From ${escapeHtml(cart.restaurant.name)}</div>
    ${cart.items.map((l) => `
      <div class="cart-line">
        <div><div>${escapeHtml(l.name)}</div><div class="small muted">${money(l.price)}</div></div>
        <div class="qty">
          <button data-id="${l.menuItemId}" data-delta="-1" aria-label="Decrease">−</button>
          <span>${l.quantity}</span>
          <button data-id="${l.menuItemId}" data-delta="1" aria-label="Increase">+</button>
        </div>
      </div>`).join('')}
    <div class="totals" style="margin-top:12px"><div class="grand"><span>Subtotal</span><span>${money(Cart.subtotal())}</span></div></div>
    <a class="btn block" style="margin-top:14px" href="cart.html">Go to checkout</a>`;

  box.querySelectorAll('.qty button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const line = Cart.get().items.find((l) => l.menuItemId === btn.dataset.id);
      Cart.setQuantity(btn.dataset.id, line.quantity + Number(btn.dataset.delta));
    });
  });
}

function renderMenu() {
  const categories = [...new Set(menu.map((m) => m.category))];
  const container = document.getElementById('menu');
  if (!menu.length) {
    container.innerHTML = '<div class="empty">This restaurant has no menu items yet.</div>';
    return;
  }
  container.innerHTML = categories.map((category) => `
    <h3 class="menu-category">${escapeHtml(category)}</h3>
    ${menu.filter((m) => m.category === category).map((m) => `
      <div class="menu-item ${m.available ? '' : 'unavailable'}">
        <div>
          <strong>${escapeHtml(m.name)}</strong>
          ${m.vegetarian ? '<span class="badge green">Veg</span>' : ''}
          ${m.available ? '' : '<span class="badge gray">Unavailable</span>'}
          <div class="small muted">${escapeHtml(m.description)}</div>
        </div>
        <div style="text-align:right">
          <div class="price">${money(m.price)}</div>
          ${canOrder ? `<button class="btn small" data-add="${m.id}" ${m.available ? '' : 'disabled'} style="margin-top:6px">Add</button>` : ''}
        </div>
      </div>`).join('')}`).join('');

  container.querySelectorAll('[data-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = menu.find((m) => m.id === btn.dataset.add);
      if (Cart.add(restaurant, item)) toast(`${item.name} added to cart`, 'success');
    });
  });
}

async function load() {
  const id = queryParam('id');
  const info = document.getElementById('restaurant-info');
  if (!id) {
    info.innerHTML = '<div class="alert error">No restaurant selected.</div>';
    return;
  }
  try {
    // GET /api/restaurants/:id returns the restaurant and its menu in one JSON response.
    const data = await api.get(`/restaurants/${encodeURIComponent(id)}`);
    restaurant = data.restaurant;
    menu = data.menu;
    document.title = `${restaurant.name} - QuickBite`;
    info.innerHTML = `
      <div class="restaurant-banner">
        <div class="restaurant-icon">${escapeHtml(restaurant.icon)}</div>
        <div>
          <h1>${escapeHtml(restaurant.name)}</h1>
          <div class="muted">${escapeHtml(restaurant.cuisine)} · <span class="rating">★ ${Number(restaurant.rating).toFixed(1)}</span>${restaurant.reviewCount ? ` (${restaurant.reviewCount} reviews)` : ''} · 🕒 ${escapeHtml(restaurant.openingHours || '')}</div>
          <p class="muted small" style="margin:6px 0 0">${escapeHtml(restaurant.description)}</p>
          <div class="small muted">📍 ${escapeHtml(restaurant.address)} · ☎ ${escapeHtml(restaurant.phone)}</div>
        </div>
      </div>`;
    renderMenu();
    // Filled in by the reviews widget when that feature is installed.
    document.getElementById('reviews-slot').innerHTML = `<div class="card" data-widget="reviews" data-restaurant-id="${escapeHtml(restaurant.id)}"></div>`;
    scanWidgets();
  } catch (err) {
    info.innerHTML = errorAlert(err);
  }
}

Features.ready.then(() => {
  canOrder = Features.has('checkout');
  if (canOrder) renderCartSummary();
  else document.getElementById('cart-summary').remove();
  load();
});
document.addEventListener('cart:changed', () => canOrder && renderCartSummary());
