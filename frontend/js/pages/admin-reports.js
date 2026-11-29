const EXTENSIONS = { 'application/json': 'json', 'application/xml': 'xml', 'text/csv': 'csv' };
const isoDay = (d) => d.toISOString().slice(0, 10);

function salesQuery() {
  const params = new URLSearchParams();
  const from = document.getElementById('from').value;
  const to = document.getElementById('to').value;
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  return `/reports/sales?${params}`;
}

/** Same URL, different Accept header: the server picks the representation. */
async function fetchAs(path, accept) {
  const res = await fetch(API_BASE + path, { headers: { Accept: accept, Authorization: `Bearer ${Auth.token}` } });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try { message = (await res.json()).error || message; } catch { /* not JSON */ }
    throw new Error(message);
  }
  return res;
}

function table(headers, rows) {
  if (!rows.length) return '<p class="small muted">Nothing in this period.</p>';
  return `<div class="table-wrap"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

async function runSales(e) {
  if (e) e.preventDefault();
  const box = document.getElementById('sales-result');
  document.getElementById('xml-preview').classList.add('hidden');
  try {
    const report = await api.get(salesQuery());
    const s = report.summary;
    const stat = (label, value) => `<div class="stat"><div class="label">${label}</div><div class="value">${value}</div></div>`;
    box.innerHTML = `
      <div class="small muted" style="margin-bottom:10px">${escapeHtml(report.period.from)} to ${escapeHtml(report.period.to)}</div>
      <div class="stat-grid">
        ${stat('Orders placed', s.ordersPlaced)}
        ${stat('Orders paid', s.ordersPaid)}
        ${stat('Gross sales', money(s.grossSales))}
        ${stat('Average order', money(s.averageOrderValue))}
        ${stat('Discounts given', money(s.discounts))}
        ${stat('Refunded', money(s.refundedAmount))}
      </div>
      <div class="grid grid-2">
        <div><h4>By restaurant</h4>${table(['Restaurant', 'Orders', 'Revenue'], report.byRestaurant.map((r) => [escapeHtml(r.restaurantName), r.orders, money(r.revenue)]))}</div>
        <div><h4>By day</h4>${table(['Date', 'Orders', 'Revenue'], report.byDay.map((d) => [escapeHtml(d.date), d.orders, money(d.revenue)]))}</div>
      </div>`;
  } catch (err) {
    box.innerHTML = errorAlert(err);
  }
}

async function download(accept) {
  try {
    const res = await fetchAs(salesQuery(), accept);
    const blob = await res.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `sales-report.${EXTENSIONS[accept]}`;
    link.click();
    URL.revokeObjectURL(link.href);
    toast(`Downloaded ${res.headers.get('content-type')}`, 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function previewXml() {
  const pre = document.getElementById('xml-preview');
  try {
    const res = await fetchAs(salesQuery(), 'application/xml');
    pre.textContent = await res.text();
    pre.classList.remove('hidden');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function reconcile(e) {
  if (e) e.preventDefault();
  const box = document.getElementById('rec-result');
  box.innerHTML = 'Asking the payment gateway for its settlement report…';
  try {
    // GET /api/reports/reconciliation?date= -> SOAP GetSettlementReport + comparison with our orders
    const r = await api.get(`/reports/reconciliation?date=${document.getElementById('rec-date').value}`);
    box.innerHTML = `
      <div class="row" style="margin:6px 0 12px">${r.matched ? '<span class="badge green">Everything matches</span>' : `<span class="badge red">${r.differences.length} difference(s)</span>`}</div>
      <div class="grid grid-2">
        <div>
          <h4>Payment gateway (SOAP)</h4>
          ${table(['', ''], [
            ['Approved', `${r.gateway.approvedCount} · ${money(r.gateway.approvedAmount)}`],
            ['Declined', r.gateway.declinedCount],
            ['Refunded', `${r.gateway.refundedCount} · ${money(r.gateway.refundedAmount)}`],
            ['Net', money(r.gateway.netAmount)],
          ])}
        </div>
        <div>
          <h4>QuickBite orders</h4>
          ${table(['', ''], [
            ['Paid orders', `${r.quickbite.paidCount} · ${money(r.quickbite.paidAmount)}`],
            ['Refunded orders', r.quickbite.refundedCount],
          ])}
        </div>
      </div>
      ${r.differences.length ? `<h4>Differences</h4>${table(['Transaction', 'Order', 'Issue'], r.differences.map((d) => [
        `<span class="mono">${escapeHtml(d.transactionId || '')}</span>`, `<span class="mono">${escapeHtml(d.orderId || '')}</span>`, escapeHtml(d.issue),
      ]))}` : ''}`;
  } catch (err) {
    box.innerHTML = errorAlert(err);
  }
}

if (requireRole('admin')) {
  const today = new Date();
  document.getElementById('to').value = isoDay(today);
  document.getElementById('from').value = isoDay(new Date(today.getTime() - 6 * 86400000));
  document.getElementById('rec-date').value = isoDay(today);
  document.getElementById('sales-form').addEventListener('submit', runSales);
  document.getElementById('rec-form').addEventListener('submit', reconcile);
  document.querySelectorAll('[data-download]').forEach((b) => b.addEventListener('click', () => download(b.dataset.download)));
  document.getElementById('preview-xml').addEventListener('click', previewXml);
  runSales();
}
