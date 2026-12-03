const entries = [];
const expanded = new Set();
const filters = { proto: '', dir: '', text: '' };
let lastId = 0;

const host = location.hostname;
document.getElementById('doc-links').innerHTML = `
  <a class="btn small secondary" href="api-docs.html">REST API docs</a>
  <a class="btn small secondary" href="http://${host}:4100/soap/payment?wsdl" target="_blank">Payment WSDL</a>
  <a class="btn small secondary" href="http://${host}:4100/" target="_blank">SOAP tester</a>`;

/* ---------------- Pretty printers ---------------- */

function formatXml(xml) {
  let indent = 0;
  return xml
    .replace(/>\s*</g, '><')
    .replace(/(>)(<)(\/*)/g, '$1\n$2$3')
    .split('\n')
    .map((line) => {
      if (/^<\/\w/.test(line)) indent = Math.max(0, indent - 1);
      const out = '  '.repeat(indent) + line;
      if (/^<\w[^>]*[^/]>$/.test(line) && !/^<\?/.test(line)) indent++;
      return out;
    })
    .join('\n');
}

function formatBody(body, format) {
  if (body === undefined || body === null || body === '') return '(empty)';
  if (format === 'XML' && typeof body === 'string') return formatXml(body);
  return typeof body === 'string' ? body : JSON.stringify(body, null, 2);
}

/* ---------------- Log ---------------- */

function matchesText(e) {
  if (!filters.text) return true;
  return `${e.url} ${e.from} ${e.to} ${e.method}`.toLowerCase().includes(filters.text);
}

function visibleEntries() {
  return entries
    .filter((e) => (!filters.proto || e.protocol === filters.proto) && (!filters.dir || e.direction === filters.dir) && matchesText(e))
    .slice()
    .reverse();
}

function renderLog() {
  const box = document.getElementById('log');
  const list = visibleEntries();
  if (!list.length) {
    box.innerHTML = '<div class="empty">No matching traffic yet. Use the website in another tab and watch messages appear here.</div>';
    return;
  }
  box.innerHTML = list.map((e) => `
    <div class="log-entry">
      <div class="log-head" data-id="${e.id}">
        <span class="dir ${e.direction}">${e.direction}</span>
        <span class="badge proto-${e.protocol}">${e.protocol}</span>
        <span class="small hide-sm">${escapeHtml(e.from)} → ${escapeHtml(e.to)}</span>
        <span class="url" title="${escapeHtml(e.url)}"><strong>${escapeHtml(e.method)}</strong> ${escapeHtml(e.url)}</span>
        <span class="${e.status >= 200 && e.status < 400 ? 'status-ok' : 'status-err'}">${e.status || 'ERR'}</span>
        <span class="small muted hide-sm">${e.durationMs} ms</span>
      </div>
      ${expanded.has(e.id) ? `
        <div class="log-body">
          <div><h4>Request (${e.format})</h4><pre>${escapeHtml(formatBody(e.requestBody, e.format))}</pre></div>
          <div><h4>Response (${e.format}) · ${new Date(e.at).toLocaleTimeString()}</h4><pre>${escapeHtml(formatBody(e.responseBody, e.format))}</pre></div>
        </div>` : ''}
    </div>`).join('');

  box.querySelectorAll('.log-head').forEach((head) => {
    head.addEventListener('click', () => {
      const id = Number(head.dataset.id);
      if (expanded.has(id)) expanded.delete(id);
      else expanded.add(id);
      renderLog();
    });
  });
}

async function pollLog() {
  if (document.getElementById('live').checked) {
    try {
      const data = await api.get(`/logs?since=${lastId}`);
      if (data.entries.length) {
        entries.push(...data.entries);
        lastId = data.entries[data.entries.length - 1].id;
        if (entries.length > 300) entries.splice(0, entries.length - 300);
        renderLog();
      }
    } catch {
      // Server restarting; try again on the next tick.
    }
  }
  setTimeout(pollLog, 1500);
}

function bindChips(containerId, key, attr) {
  const container = document.getElementById(containerId);
  container.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      filters[key] = chip.dataset[attr];
      container.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === chip));
      renderLog();
    });
  });
}

bindChips('proto-filter', 'proto', 'proto');
bindChips('dir-filter', 'dir', 'dir');

document.getElementById('clear-log').addEventListener('click', async () => {
  await api.delete('/logs');
  entries.length = 0;
  expanded.clear();
  renderLog();
});

document.getElementById('log-search').addEventListener('input', (e) => {
  filters.text = e.target.value.trim().toLowerCase();
  renderLog();
});

if (requireRole('admin')) pollLog();
