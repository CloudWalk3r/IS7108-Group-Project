let currentOrder = null;

const nextYear = new Date().getFullYear() + 2;
const TEST_CARDS = [
  { label: 'Visa - approved', cardNumber: '4111 1111 1111 1111', expiryYear: nextYear },
  { label: 'Mastercard - approved', cardNumber: '5555 5555 5555 4444', expiryYear: nextYear },
  { label: 'Declined by bank', cardNumber: '4000 0000 0000 0002', expiryYear: nextYear },
  { label: 'Insufficient funds', cardNumber: '4000 0000 0000 9995', expiryYear: nextYear },
  { label: 'Invalid number (SOAP Fault)', cardNumber: '4111 1111 1111 1112', expiryYear: nextYear },
  { label: 'Expired card (SOAP Fault)', cardNumber: '4111 1111 1111 1111', expiryYear: 2020 },
];

/** Where to send the customer after paying: the tracking page if it exists. */
function orderPage(order) {
  if (Features.has('tracking')) return `track.html?id=${encodeURIComponent(order.id)}`;
  return 'orders.html';
}

function renderSummary(order) {
  document.getElementById('payment-summary').innerHTML = `
    <h3>Order <span class="mono small">${escapeHtml(order.id)}</span></h3>
    <div class="small muted">${escapeHtml(order.restaurantName)} → ${escapeHtml(order.zone.name)}</div>
    <div style="margin:8px 0">${statusBadge(order.status)}</div>
    ${order.items.map((i) => `<div class="cart-line small"><span>${i.quantity} × ${escapeHtml(i.name)}</span><span>${money(i.lineTotal)}</span></div>`).join('')}
    <div class="totals" style="margin-top:10px">
      <div><span>Subtotal</span><span>${money(order.subtotal)}</span></div>
      ${order.discount ? `<div style="color:var(--success)"><span>Promo ${escapeHtml(order.promoCode || '')}</span><span>− ${money(order.discount)}</span></div>` : ''}
      <div><span>Delivery (${order.distanceKm} km)</span><span>${money(order.deliveryFee)}</span></div>
      <div class="grand"><span>Total</span><span>${money(order.total)}</span></div>
    </div>`;
  const button = document.getElementById('pay-btn');
  button.textContent = `Pay ${money(order.total)}`;
  button.disabled = false;
}

function renderTestCards() {
  const container = document.getElementById('test-cards');
  container.innerHTML = TEST_CARDS.map((c, i) => `<button type="button" class="chip" data-card="${i}">${escapeHtml(c.label)}</button>`).join('');
  container.querySelectorAll('[data-card]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const card = TEST_CARDS[Number(chip.dataset.card)];
      document.getElementById('cardNumber').value = card.cardNumber;
      document.getElementById('expiryMonth').value = 12;
      document.getElementById('expiryYear').value = card.expiryYear;
      document.getElementById('cvv').value = '123';
      if (!document.getElementById('cardHolderName').value) document.getElementById('cardHolderName').value = 'Demo Customer';
    });
  });
}

async function pay(e) {
  e.preventDefault();
  const form = e.target;
  const errorBox = document.getElementById('payment-error');
  const button = document.getElementById('pay-btn');
  const body = formBody(form, { numbers: ['expiryMonth', 'expiryYear'] });

  errorBox.innerHTML = '';
  button.disabled = true;
  button.textContent = 'Contacting payment gateway…';
  try {
    // POST /api/orders/:id/payment -> server calls SOAP ProcessPayment, then books delivery over REST
    const { order } = await api.post(`/orders/${encodeURIComponent(currentOrder.id)}/payment`, body);
    toast('Payment approved! Your rider is on the way.', 'success');
    location.href = orderPage(order);
  } catch (err) {
    if (err.body && err.body.order) {
      currentOrder = err.body.order;
      renderSummary(currentOrder);
      if (currentOrder.status === 'CANCELLED') {
        errorBox.innerHTML = errorAlert(err) + `<a class="btn secondary" href="${orderPage(currentOrder)}">View order</a>`;
        button.disabled = true;
        return;
      }
    }
    errorBox.innerHTML = errorAlert(err);
    showFieldErrors(form, err);
  } finally {
    if (currentOrder && currentOrder.status !== 'CANCELLED') {
      button.disabled = false;
      button.textContent = `Pay ${money(currentOrder.total)}`;
    }
  }
}

async function init() {
  if (!requireLogin()) return;
  renderTestCards();
  document.getElementById('payment-form').addEventListener('submit', pay);
  document.getElementById('cardHolderName').value = Auth.user ? Auth.user.name : '';

  const id = queryParam('id');
  if (!id) {
    document.querySelector('main').innerHTML = '<div class="alert error">No order selected. <a href="orders.html">See your orders</a>.</div>';
    return;
  }
  try {
    await Features.ready;
    const { order } = await api.get(`/orders/${encodeURIComponent(id)}`);
    if (!['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(order.status)) {
      location.href = orderPage(order);
      return;
    }
    currentOrder = order;
    renderSummary(order);
    if (order.status === 'PAYMENT_FAILED' && order.payment) {
      document.getElementById('payment-error').innerHTML = `<div class="alert error">Previous attempt declined: ${escapeHtml(order.payment.message)}. Try another card.</div>`;
    }
  } catch (err) {
    document.querySelector('main').innerHTML = errorAlert(err);
  }
}

init();
