const ACTIVE = ['PENDING_PAYMENT', 'PAYMENT_FAILED', 'CONFIRMED', 'PICKED_UP', 'ON_THE_WAY'];
let orders = [];
let filter = '';

function matches(order) {
  if (!filter) return true;
  if (filter === 'active') return ACTIVE.includes(order.status);
  return order.status === filter;
}

function actions(o) {
  const links = [];
  if (Features.has('payments') && ['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(o.status)) {
    links.push(`<a class="btn small" href="payment.html?id=${encodeURIComponent(o.id)}">Pay now</a>`);
  }
  if (Features.has('tracking')) links.push(`<a class="btn small secondary" href="track.html?id=${encodeURIComponent(o.id)}">Details</a>`);
  return links.join('');
}

function render() {
  const box = document.getElementById('orders');
  if (!orders.length) {
    box.innerHTML = '<div class="card empty"><div class="big">🧾</div><p>No orders yet.</p><a class="btn" href="index.html">Order something tasty</a></div>';
    return;
  }
  const visible = orders.filter(matches);
  if (!visible.length) {
    box.innerHTML = '<div class="card empty">No orders match this filter.</div>';
    return;
  }
  box.innerHTML = visible.map((o) => `
    <div class="card order-row">
      <div>
        <strong>${escapeHtml(o.restaurantName)}</strong> <span class="small muted mono">${escapeHtml(o.id)}</span>
        <div class="small muted">${formatDate(o.createdAt)} · ${o.items.reduce((n, i) => n + i.quantity, 0)} item(s) · ${escapeHtml(o.zone.name)}</div>
        <div class="small muted">${o.items.map((i) => `${i.quantity} × ${escapeHtml(i.name)}`).join(', ')}</div>
      </div>
      <div class="row wrap" style="justify-content:flex-end">
        ${statusBadge(o.status)}
        <div style="text-align:right">
          <strong>${money(o.total)}</strong>
          ${o.discount ? `<div class="small" style="color:var(--success)">saved ${money(o.discount)}</div>` : ''}
        </div>
        ${actions(o)}
      </div>
    </div>`).join('');
}

async function load() {
  try {
    // GET /api/orders -> the logged-in customer's orders, newest first
    ({ orders } = await api.get('/orders'));
    await Features.ready;
    render();
  } catch (err) {
    document.getElementById('orders').innerHTML = errorAlert(err);
  }
}

if (requireLogin()) {
  document.querySelectorAll('#status-filter .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      filter = chip.dataset.filter;
      document.querySelectorAll('#status-filter .chip').forEach((c) => c.classList.toggle('active', c === chip));
      render();
    });
  });
  load();
}
