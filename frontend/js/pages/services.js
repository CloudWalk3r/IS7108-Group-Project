const host = location.hostname;
const REFRESH_MS = 5000;

document.getElementById('doc-links').innerHTML = `
  <a class="btn small secondary" href="http://${host}:4000/registry/services" target="_blank">Registry JSON</a>
  <a class="btn small secondary" href="http://${host}:4100/soap/payment?wsdl" target="_blank">Payment WSDL</a>`;

function ago(iso) {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return seconds < 60 ? `${seconds}s ago` : `${Math.round(seconds / 60)} min ago`;
}

function card(s) {
  const wsdl = (s.endpoints || []).find((e) => e.wsdl);
  const openapi = (s.endpoints || []).find((e) => e.openapi);
  const ops = (s.endpoints || []).filter((e) => e.operation || e.method);
  return `
    <div class="service-card">
      <div class="row between">
        <h3>${escapeHtml(s.name)}</h3>
        <div class="row"><span class="badge proto-${escapeHtml(s.type)}">${escapeHtml(s.type)}</span><span class="badge ${s.status === 'UP' ? 'green' : 'red'}">${escapeHtml(s.status)}</span></div>
      </div>
      <div class="small muted" style="margin:4px 0">${escapeHtml(s.description || '')}</div>
      <div class="url">${escapeHtml(s.url)}</div>
      ${ops.length ? `<div class="small muted" style="margin-top:6px">${ops.map((e) => escapeHtml(e.operation || `${e.method} ${e.path}`)).join(' · ')}</div>` : ''}
      <div class="small" style="margin-top:6px">
        ${wsdl ? `<a href="${escapeHtml(wsdl.wsdl)}" target="_blank">View WSDL</a>` : ''}
        ${openapi ? `<a href="${escapeHtml(openapi.openapi)}" target="_blank">View OpenAPI</a>` : ''}
      </div>
      <div class="small muted" style="margin-top:6px">id <span class="mono">${escapeHtml(s.id)}</span> · heartbeat ${ago(s.lastHeartbeat)}</div>
    </div>`;
}

async function load() {
  const box = document.getElementById('services');
  try {
    // GET /api/services -> the API asks the Service Registry (GET /registry/services)
    const { services } = await api.get('/services');
    document.getElementById('updated').textContent = `updated ${new Date().toLocaleTimeString()}`;

    const byName = new Map();
    for (const s of services) byName.set(s.name, [...(byName.get(s.name) || []), s]);
    const stat = (label, value) => `<div class="stat card" style="margin:0"><div class="label">${label}</div><div class="value">${value}</div></div>`;
    document.getElementById('stats').innerHTML = [
      stat('Services', byName.size),
      stat('Instances', services.length),
      stat('Up', services.filter((s) => s.status === 'UP').length),
      stat('SOAP / REST', `${services.filter((s) => s.type === 'SOAP').length} / ${services.filter((s) => s.type === 'REST').length}`),
    ].join('');

    if (!services.length) {
      box.innerHTML = '<div class="muted">No services registered yet.</div>';
      return;
    }
    box.innerHTML = [...byName.entries()].map(([name, instances]) => `
      <h4 style="margin:14px 0 8px">${escapeHtml(name)} <span class="muted small">(${instances.length} instance${instances.length > 1 ? 's' : ''})</span></h4>
      <div class="grid grid-3">${instances.map(card).join('')}</div>`).join('');
  } catch (err) {
    box.innerHTML = errorAlert(err);
  }
}

if (requireRole('admin')) {
  load();
  setInterval(load, REFRESH_MS);
}
