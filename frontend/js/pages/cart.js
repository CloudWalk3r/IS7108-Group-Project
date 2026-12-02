let currentQuote = null;
let appliedPromo = null; // { code, discount, description }

function renderCart() {
  const cart = Cart.get();
  const box = document.getElementById('cart-items');
  if (!cart.items.length) {
    document.getElementById('checkout-view').innerHTML = `
      <div class="card empty"><div class="big">🛒</div><p>Your cart is empty.</p><a class="btn" href="index.html">Browse restaurants</a></div>`;
    return false;
  }
  box.innerHTML = `
    <div class="row between"><h3>${escapeHtml(cart.restaurant.name)}</h3><button class="btn small secondary" id="clear-cart">Clear cart</button></div>
    ${cart.items.map((l) => `
      <div class="cart-line">
        <div><div>${escapeHtml(l.name)}</div><div class="small muted">${money(l.price)} each</div></div>
        <div class="row">
          <div class="qty">
            <button data-id="${l.menuItemId}" data-delta="-1" aria-label="Decrease">−</button>
            <span>${l.quantity}</span>
            <button data-id="${l.menuItemId}" data-delta="1" aria-label="Increase">+</button>
          </div>
          <strong style="min-width:110px;text-align:right">${money(l.price * l.quantity)}</strong>
        </div>
      </div>`).join('')}`;

  box.querySelectorAll('.qty button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const line = Cart.get().items.find((l) => l.menuItemId === btn.dataset.id);
      Cart.setQuantity(btn.dataset.id, line.quantity + Number(btn.dataset.delta));
    });
  });
  document.getElementById('clear-cart').addEventListener('click', () => Cart.clear());
  renderTotals();
  return true;
}

function renderTotals() {
  const subtotal = Cart.subtotal();
  const fee = currentQuote && currentQuote.deliverable ? currentQuote.fee : null;
  const discount = appliedPromo ? appliedPromo.discount : 0;
  document.getElementById('totals').innerHTML = `
    <div><span>Subtotal</span><span>${money(subtotal)}</span></div>
    ${appliedPromo ? `<div style="color:var(--success)"><span>Promo ${escapeHtml(appliedPromo.code)}</span><span>− ${money(discount)}</span></div>` : ''}
    <div><span>Delivery fee</span><span>${fee === null ? '—' : money(fee)}</span></div>
    <div class="grand"><span>Total</span><span>${money(subtotal - discount + (fee || 0))}</span></div>`;
}

async function loadZones() {
  const select = document.getElementById('zoneId');
  try {
    // GET /api/delivery/zones (the API fetches these from the Delivery Service)
    const { zones } = await api.get('/delivery/zones');
    select.innerHTML = '<option value="">Select your area</option>' +
      zones.map((z) => `<option value="${escapeHtml(z.id)}">${escapeHtml(z.name)}</option>`).join('');
  } catch (err) {
    select.innerHTML = '<option value="">Delivery areas unavailable</option>';
    document.getElementById('checkout-error').innerHTML = errorAlert(err);
  }
}

async function updateQuote() {
  const zoneId = document.getElementById('zoneId').value;
  const box = document.getElementById('quote-box');
  const cart = Cart.get();
  currentQuote = null;
  renderTotals();
  if (!zoneId || !cart.restaurant) {
    box.textContent = 'Choose a delivery area to get the delivery fee.';
    return;
  }
  box.innerHTML = 'Getting a quote from the Delivery Service…';
  try {
    // POST /api/delivery/quotes { restaurantId, zoneId } -> { quote: { fee, etaMinutes, distanceKm, deliverable } }
    const { quote } = await api.post('/delivery/quotes', { restaurantId: cart.restaurant.id, zoneId });
    currentQuote = quote;
    box.innerHTML = quote.deliverable
      ? `🛵 ${quote.distanceKm} km · about <strong>${quote.etaMinutes} min</strong> · fee ${money(quote.fee)}`
      : `<span class="badge red">Out of range</span> ${escapeHtml(quote.zone.name)} is ${quote.distanceKm} km away. We deliver up to 25 km.`;
    renderTotals();
  } catch (err) {
    box.innerHTML = errorAlert(err);
  }
}

async function applyPromo(e) {
  e.preventDefault();
  const box = document.getElementById('promo-box');
  const code = document.getElementById('promoCode').value.trim();
  appliedPromo = null;
  if (!code) {
    box.innerHTML = '';
    renderTotals();
    return;
  }
  if (!requireLogin()) return;
  try {
    // POST /api/promotions/validate { code, subtotal } -> { discount, promotion }
    const result = await api.post('/promotions/validate', { code, subtotal: Cart.subtotal() });
    appliedPromo = { code: result.promotion.code, discount: result.discount, description: result.promotion.description };
    box.innerHTML = `<span class="badge green">Applied</span> ${escapeHtml(result.promotion.description)}`;
  } catch (err) {
    box.innerHTML = `<span style="color:var(--danger)">${escapeHtml(err.message)}</span>`;
  }
  renderTotals();
}

async function placeOrder() {
  if (!requireLogin()) return;
  const form = document.getElementById('delivery-form');
  const errorBox = document.getElementById('checkout-error');
  const button = document.getElementById('place-order');
  const cart = Cart.get();
  const fields = formBody(form);

  errorBox.innerHTML = '';
  button.disabled = true;
  try {
    // POST /api/orders -> 201 { order } (status PENDING_PAYMENT)
    const { order } = await api.post('/orders', {
      restaurantId: cart.restaurant.id,
      items: cart.items.map((l) => ({ menuItemId: l.menuItemId, quantity: l.quantity })),
      ...fields,
      ...(appliedPromo ? { promoCode: appliedPromo.code } : {}),
    });
    Cart.clear();
    await Features.ready;
    location.href = Features.has('payments') ? `payment.html?id=${encodeURIComponent(order.id)}` : 'orders.html';
  } catch (err) {
    errorBox.innerHTML = errorAlert(err);
    showFieldErrors(form, err);
    if (err.details && err.details.some((d) => d.field === 'promoCode')) {
      appliedPromo = null;
      renderTotals();
    }
  } finally {
    button.disabled = false;
  }
}

function init() {
  if (!renderCart()) return;
  const user = Auth.user;
  if (user) {
    document.getElementById('customerName').value = user.name;
    document.getElementById('customerPhone').value = user.phone || '';
  }
  document.getElementById('zoneId').addEventListener('change', updateQuote);
  document.getElementById('place-order').addEventListener('click', placeOrder);
  document.getElementById('promo-form').addEventListener('submit', applyPromo);
  document.addEventListener('cart:changed', () => {
    appliedPromo = null;
    if (!renderCart()) return;
    document.getElementById('promo-box').innerHTML = '';
    renderTotals();
  });
  loadZones();
}

init();
