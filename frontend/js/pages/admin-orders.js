const CANCELLABLE = ['PENDING_PAYMENT', 'PAYMENT_FAILED', 'CONFIRMED'];

function renderStats(orders) {
  const approved = orders.filter((o) => o.payment && o.payment.status === 'APPROVED');
  const refunded = orders.filter((o) => o.payment && o.payment.status === 'REFUNDED');
  const stat = (label, value) => `<div class="stat"><div class="label">${label}</div><div class="value">${value}</div></div>`;
  document.getElementById('stats').innerHTML = [
    stat('Orders', orders.length),
    stat('Paid', approved.length),
    stat('Revenue', money(approved.reduce((s, o) => s + o.total, 0))),
    stat('Refunded', money(refunded.reduce((s, o) => s + o.total, 0))),
  ].join('');
}

async function checkWithGateway(btn) {
  const cell = btn.closest('td');
  btn.disabled = true;
  try {
    // GET /api/orders/:id/payment -> SOAP GetPaymentStatus
    const { payment } = await api.get(`/orders/${encodeURIComponent(btn.dataset.verify)}/payment`);
    cell.innerHTML = `${statusBadge(payment.status)}<div class="small muted">gateway confirmed</div>`;
  } catch (err) {
    toast(err.message, 'error');
    btn.disabled = false;
  }
}

async function cancelOrder(id) {
  if (!confirm('Cancel this order? Paid orders are refunded through the SOAP payment gateway.')) return;
  try {
    // PATCH /api/orders/:id { status: "CANCELLED" } -> REST cancel delivery + SOAP RefundPayment
    await api.patch(`/orders/${encodeURIComponent(id)}`, { status: 'CANCELLED', reason: 'Cancelled by restaurant/admin' });
    toast('Order cancelled', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
  loadOrders();
}

async function loadOrders() {
  const box = document.getElementById('orders-table');
  const status = document.getElementById('status-filter').value;
  try {
    // GET /api/orders?status=... (admins see every customer's orders)
    const { orders } = await api.get(`/orders${status ? `?status=${status}` : ''}`);
    renderStats(orders);
    if (!orders.length) {
      box.innerHTML = '<div class="empty">No orders.</div>';
      return;
    }
    const detailLink = (o) => (Features.has('tracking')
      ? `<a class="mono small" href="track.html?id=${encodeURIComponent(o.id)}">${escapeHtml(o.id)}</a>`
      : `<span class="mono small">${escapeHtml(o.id)}</span>`);
    box.innerHTML = `
      <table>
        <thead><tr><th>Order</th><th>Customer</th><th>Restaurant</th><th>Total</th><th>Status</th><th>Payment</th><th>Placed</th><th></th></tr></thead>
        <tbody>
          ${orders.map((o) => `
            <tr>
              <td>${detailLink(o)}</td>
              <td>${escapeHtml(o.customerName)}<div class="small muted">${escapeHtml(o.zone.name)}</div></td>
              <td>${escapeHtml(o.restaurantName)}</td>
              <td>${money(o.total)}${o.discount ? `<div class="small muted">promo ${escapeHtml(o.promoCode)}</div>` : ''}</td>
              <td>${statusBadge(o.status)}</td>
              <td>${o.payment
                ? `${statusBadge(o.payment.status)}<div class="small muted mono">${escapeHtml(o.payment.transactionId)}</div><button class="link-btn" data-verify="${o.id}">Check with gateway</button>`
                : '<span class="muted small">—</span>'}</td>
              <td class="small">${formatDate(o.createdAt)}</td>
              <td>${CANCELLABLE.includes(o.status) ? `<button class="btn small danger" data-cancel="${o.id}">Cancel</button>` : ''}</td>
            </tr>`).join('')}
        </tbody>
      </table>`;
    box.querySelectorAll('[data-cancel]').forEach((btn) => btn.addEventListener('click', () => cancelOrder(btn.dataset.cancel)));
    box.querySelectorAll('[data-verify]').forEach((btn) => btn.addEventListener('click', () => checkWithGateway(btn)));
  } catch (err) {
    box.innerHTML = errorAlert(err);
  }
}

if (requireRole('admin')) {
  document.getElementById('refresh').addEventListener('click', loadOrders);
  document.getElementById('status-filter').addEventListener('change', loadOrders);
  Features.ready.then(loadOrders);
}
