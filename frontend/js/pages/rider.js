const NEXT_STEP = {
  ASSIGNED: ['PICKED_UP', 'Picked up from restaurant'],
  PICKED_UP: ['ON_THE_WAY', 'On the way'],
  ON_THE_WAY: ['DELIVERED', 'Delivered to customer'],
};
const DELIVERY_BADGES = {
  ASSIGNED: ['blue', 'Assigned'],
  PICKED_UP: ['orange', 'Picked up'],
  ON_THE_WAY: ['orange', 'On the way'],
  DELIVERED: ['green', 'Delivered'],
  CANCELLED: ['gray', 'Cancelled'],
};
const REFRESH_MS = 5000;

function badge(status) {
  const [color, label] = DELIVERY_BADGES[status] || ['gray', status];
  return `<span class="badge ${color}">${label}</span>`;
}

function renderJob(d) {
  const next = NEXT_STEP[d.status];
  return `
    <div class="job">
      <div class="row between wrap">
        <div>
          <strong>${escapeHtml(d.restaurantName)}</strong> → ${escapeHtml(d.zone.name)}
          <div class="small muted mono">${escapeHtml(d.id)} · order ${escapeHtml(d.orderId)}</div>
        </div>
        ${badge(d.status)}
      </div>
      <div class="small" style="margin:8px 0">
        <div>👤 ${escapeHtml(d.customerName)} · ☎ ${escapeHtml(d.customerPhone)}</div>
        <div>📍 ${escapeHtml(d.address)}</div>
        <div class="muted">🛵 ${escapeHtml(d.rider.name)} · ${d.distanceKm} km · fee ${money(d.fee)}${d.servedBy ? ` · served by ${escapeHtml(d.servedBy)}` : ''}</div>
      </div>
      ${d.status === 'CANCELLED' ? '' : `<div class="progress"><div style="width:${d.progress}%"></div></div>`}
      ${next ? `<div class="row" style="margin-top:10px"><button class="btn small" data-id="${escapeHtml(d.id)}" data-status="${next[0]}">Mark: ${next[1]}</button></div>` : ''}
    </div>`;
}

let timer = null;

async function load() {
  clearTimeout(timer);
  const box = document.getElementById('jobs');
  const all = document.getElementById('show-all').checked;
  try {
    // GET /api/rider/deliveries (?all=true includes delivered and cancelled jobs)
    const { deliveries } = await api.get(`/rider/deliveries${all ? '?all=true' : ''}`);
    deliveries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    box.innerHTML = deliveries.length
      ? deliveries.map(renderJob).join('')
      : '<div class="card empty"><div class="big">🛵</div>No deliveries right now. New jobs appear here when customers pay.</div>';
    document.getElementById('updated').textContent = `Updated ${new Date().toLocaleTimeString()}`;

    box.querySelectorAll('[data-status]').forEach((btn) => btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        // PATCH /api/rider/deliveries/:id { status }
        await api.patch(`/rider/deliveries/${encodeURIComponent(btn.dataset.id)}`, { status: btn.dataset.status });
        toast(`Delivery marked ${btn.dataset.status.replace(/_/g, ' ').toLowerCase()}`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
      load();
    }));
  } catch (err) {
    box.innerHTML = errorAlert(err);
  }
  timer = setTimeout(load, REFRESH_MS);
}

if (requireRole('rider', 'admin')) {
  document.getElementById('show-all').addEventListener('change', load);
  load();
}
