const ACTIVE = ['CONFIRMED', 'PICKED_UP', 'ON_THE_WAY'];
const STEPS = [
  ['PLACED', 'Placed'],
  ['PAID', 'Paid'],
  ['CONFIRMED', 'Rider assigned'],
  ['PICKED_UP', 'Picked up'],
  ['ON_THE_WAY', 'On the way'],
  ['DELIVERED', 'Delivered'],
];
const POLL_MS = 4000;
let pollTimer = null;

function stepIndex(order) {
  const reached = new Set(order.history.map((h) => h.status));
  let index = 0;
  STEPS.forEach(([key], i) => {
    if (key === 'PLACED' || reached.has(key) || key === order.status) index = i;
  });
  return index;
}

function renderStepper(order) {
  if (['CANCELLED', 'PAYMENT_FAILED', 'PENDING_PAYMENT'].includes(order.status)) return '';
  const current = stepIndex(order);
  const done = (i) => i < current || order.status === 'DELIVERED';
  return `<div class="stepper">${STEPS.map(([, label], i) => `
    <div class="step ${done(i) ? 'done' : i === current ? 'current' : ''}">
      <div class="dot">${done(i) ? '✓' : i + 1}</div>${label}
    </div>`).join('')}</div>`;
}

function renderDelivery(order) {
  const d = order.delivery;
  if (!d) return '';
  const remaining = d.secondsRemaining ? `${Math.ceil(d.secondsRemaining / 60)} min (demo speed)` : '';
  return `
    <div class="card">
      <div class="row between"><h3>Delivery</h3><span class="small muted mono">${escapeHtml(d.id)}</span></div>
      ${order.trackingUnavailable ? '<div class="alert error">Live tracking is temporarily unavailable (Delivery Service unreachable).</div>' : ''}
      <div class="row" style="margin:10px 0">
        <div class="restaurant-icon" style="width:48px;height:48px;font-size:1.6rem">🛵</div>
        <div>
          <strong>${escapeHtml(d.rider.name)}</strong> · ${escapeHtml(d.rider.vehicle)}
          <div class="small muted">☎ ${escapeHtml(d.rider.phone)}</div>
        </div>
      </div>
      ${order.status === 'CANCELLED' ? '' : `
        <div class="progress"><div style="width:${order.status === 'DELIVERED' ? 100 : d.progress || 0}%"></div></div>
        <div class="row between small muted" style="margin-top:6px">
          <span>${escapeHtml(order.restaurantName)}</span>
          <span>${order.status === 'DELIVERED' ? 'Delivered' : remaining ? `Arriving in ${remaining}` : ''}</span>
          <span>${escapeHtml(order.zone.name)}</span>
        </div>
        ${d.riderLocation ? `<div class="small muted" style="margin-top:6px">Rider location: <span class="mono">${d.riderLocation.lat}, ${d.riderLocation.lng}</span></div>` : ''}
        ${d.servedBy ? `<div class="small muted">Answered by delivery instance <span class="mono">${escapeHtml(d.servedBy)}</span></div>` : ''}`}
      <p class="ws-note" style="margin-top:12px">This page polls <code>GET /api/orders/${escapeHtml(order.id)}/tracking</code>; the API asks the Delivery Service <code>GET /api/v1/deliveries/${escapeHtml(d.id)}</code>. Status changes are also pushed to the API by a signed webhook.</p>
    </div>`;
}

function renderPayment(order) {
  const p = order.payment;
  if (!p || !Features.has('payments')) return '';
  return `
    <div class="card">
      <div class="row between"><h3>Payment</h3>${statusBadge(p.status)}</div>
      <div class="small">
        <div>${escapeHtml(p.cardBrand)} ${escapeHtml(p.maskedCardNumber)}</div>
        <div class="muted">Transaction <span class="mono">${escapeHtml(p.transactionId)}</span></div>
        ${p.refundId ? `<div class="muted">Refund <span class="mono">${escapeHtml(p.refundId)}</span></div>` : ''}
        <div class="muted">${escapeHtml(p.message || '')}</div>
      </div>
      <button class="btn small secondary" id="verify-payment" style="margin-top:10px">Verify with bank (SOAP GetPaymentStatus)</button>
      <div id="verify-result" class="small" style="margin-top:8px"></div>
    </div>`;
}

function canCancel(order) {
  return Features.has('payments') && ['PENDING_PAYMENT', 'PAYMENT_FAILED', 'CONFIRMED'].includes(order.status);
}

function renderDetail(order) {
  const box = document.getElementById('order-detail');
  box.innerHTML = `
    <div class="layout-sidebar">
      <div>
        <div class="card">
          <div class="row between wrap">
            <div>
              <h1 style="margin:0">${escapeHtml(order.restaurantName)}</h1>
              <div class="small muted">Order <span class="mono">${escapeHtml(order.id)}</span> · ${formatDate(order.createdAt)}</div>
            </div>
            ${statusBadge(order.status)}
          </div>
          ${renderStepper(order)}
          <div class="row wrap" style="margin-top:14px">
            ${Features.has('payments') && ['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(order.status) ? `<a class="btn" href="payment.html?id=${encodeURIComponent(order.id)}">Pay now</a>` : ''}
            ${canCancel(order) ? '<button class="btn danger" id="cancel-order">Cancel order</button>' : ''}
          </div>
        </div>
        ${renderDelivery(order)}
        ${order.status === 'DELIVERED' ? `<div class="card" data-widget="reviews" data-restaurant-id="${escapeHtml(order.restaurantId)}"></div>` : ''}
        <div class="card">
          <h3>History</h3>
          <ul class="history">
            ${order.history.slice().reverse().map((h) => `<li><strong>${escapeHtml(h.status.replace(/_/g, ' '))}</strong> · <span class="muted">${formatDate(h.at)}</span><div class="small muted">${escapeHtml(h.note || '')}</div></li>`).join('')}
          </ul>
        </div>
      </div>
      <aside>
        <div class="card">
          <h3>Items</h3>
          ${order.items.map((i) => `<div class="cart-line small"><span>${i.quantity} × ${escapeHtml(i.name)}</span><span>${money(i.lineTotal)}</span></div>`).join('')}
          <div class="totals" style="margin-top:10px">
            <div><span>Subtotal</span><span>${money(order.subtotal)}</span></div>
            ${order.discount ? `<div style="color:var(--success)"><span>Promo ${escapeHtml(order.promoCode || '')}</span><span>− ${money(order.discount)}</span></div>` : ''}
            <div><span>Delivery (${order.distanceKm} km)</span><span>${money(order.deliveryFee)}</span></div>
            <div class="grand"><span>Total</span><span>${money(order.total)}</span></div>
          </div>
          <hr class="divider">
          <div class="small"><strong>Deliver to</strong><br>${escapeHtml(order.customerName)} · ${escapeHtml(order.customerPhone)}<br>${escapeHtml(order.address)}, ${escapeHtml(order.zone.name)}</div>
          ${order.notes ? `<div class="small muted" style="margin-top:6px">Note: ${escapeHtml(order.notes)}</div>` : ''}
        </div>
        ${renderPayment(order)}
      </aside>
    </div>`;

  const cancel = document.getElementById('cancel-order');
  if (cancel) cancel.addEventListener('click', () => cancelOrder(order));
  const verify = document.getElementById('verify-payment');
  if (verify) verify.addEventListener('click', () => verifyPayment(order));
  scanWidgets();
}

async function verifyPayment(order) {
  const out = document.getElementById('verify-result');
  out.textContent = 'Asking the payment gateway…';
  try {
    // GET /api/orders/:id/payment -> server calls SOAP GetPaymentStatus
    const { payment } = await api.get(`/orders/${encodeURIComponent(order.id)}/payment`);
    out.innerHTML = `Gateway says: ${statusBadge(payment.status)} ${money(payment.amount)} ${payment.refundedAt ? `· refunded ${formatDate(payment.refundedAt)}` : ''}`;
  } catch (err) {
    out.innerHTML = errorAlert(err);
  }
}

async function cancelOrder(order) {
  const paid = order.payment && order.payment.status === 'APPROVED';
  if (!confirm(paid ? `Cancel this order? ${money(order.total)} will be refunded to your card.` : 'Cancel this order?')) return;
  clearTimeout(pollTimer);
  try {
    // PATCH /api/orders/:id { status: "CANCELLED" } -> cancels delivery (REST) and refunds (SOAP RefundPayment)
    const { order: updated } = await api.patch(`/orders/${encodeURIComponent(order.id)}`, { status: 'CANCELLED', reason: 'Cancelled by customer' });
    toast(paid ? 'Order cancelled and refunded' : 'Order cancelled', 'success');
    renderDetail(updated);
  } catch (err) {
    toast(err.message, 'error');
    load(order.id);
  }
}

async function load(id) {
  clearTimeout(pollTimer);
  try {
    // GET /api/orders/:id/tracking (the API pulls live status from the Delivery Service)
    const { order } = await api.get(`/orders/${encodeURIComponent(id)}/tracking`);
    renderDetail(order);
    if (ACTIVE.includes(order.status)) pollTimer = setTimeout(() => load(id), POLL_MS);
  } catch (err) {
    document.getElementById('order-detail').innerHTML = errorAlert(err);
  }
}

async function init() {
  if (!requireLogin()) return;
  const id = queryParam('id');
  if (!id) {
    document.getElementById('order-detail').innerHTML = '<div class="alert error">No order selected. <a href="orders.html">See your orders</a>.</div>';
    return;
  }
  await Features.ready;
  load(id);
}

init();
