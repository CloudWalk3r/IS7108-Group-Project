/** Renders the OpenAPI 3 document served at /api/docs/openapi.json. */
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
let spec = null;
let activeTag = '';

document.getElementById('wsdl-link').href = `http://${location.hostname}:4100/soap/payment?wsdl`;

function resolve(schema, depth = 0) {
  if (!schema || depth > 5) return schema;
  if (schema.$ref) return resolve(spec.components.schemas[schema.$ref.split('/').pop()], depth + 1);
  return schema;
}

/** Builds a sample JSON body from a schema so readers can see the shape. */
function sample(schema, depth = 0) {
  const s = resolve(schema, depth);
  if (!s || depth > 5) return null;
  if (s.example !== undefined) return s.example;
  if (s.enum) return s.enum[0];
  switch (s.type) {
    case 'object': return Object.fromEntries(Object.entries(s.properties || {}).map(([k, v]) => [k, sample(v, depth + 1)]));
    case 'array': return [sample(s.items, depth + 1)];
    case 'integer': case 'number': return 0;
    case 'boolean': return true;
    default: return s.format === 'date' ? '2026-12-01' : 'string';
  }
}

function responseText(response) {
  const r = response.$ref ? spec.components.responses[response.$ref.split('/').pop()] : response;
  const types = r.content ? Object.keys(r.content).filter((t) => t !== 'application/json' || Object.keys(r.content).length > 1) : [];
  return `${escapeHtml(r.description || '')}${types.length ? ` <span class="muted">(${types.map(escapeHtml).join(', ')})</span>` : ''}`;
}

function renderOperation(path, method, op, sharedParams) {
  const params = [...(sharedParams || []), ...(op.parameters || [])];
  const body = op.requestBody && op.requestBody.content && op.requestBody.content['application/json'];
  return `
    <details class="endpoint">
      <summary>
        <span class="method ${method}">${method.toUpperCase()}</span>
        <span class="path">/api${escapeHtml(path)}</span>
        <span class="small muted" style="flex:1">${escapeHtml(op.summary || '')}</span>
        ${op.security ? '<span class="badge yellow" title="Needs Authorization: Bearer token">🔒 auth</span>' : ''}
      </summary>
      <div class="body">
        ${params.length ? `<h4>Parameters</h4><table><thead><tr><th>Name</th><th>In</th><th>Type</th><th>Description</th></tr></thead><tbody>
          ${params.map((p) => `<tr><td class="mono">${escapeHtml(p.name)}${p.required ? ' *' : ''}</td><td>${escapeHtml(p.in)}</td><td>${escapeHtml((p.schema && (p.schema.enum ? p.schema.enum.join(' | ') : p.schema.type)) || '')}</td><td class="small">${escapeHtml(p.description || '')}</td></tr>`).join('')}
        </tbody></table>` : ''}
        ${body ? `<h4>Request body (application/json)</h4><pre>${escapeHtml(JSON.stringify(sample(body.schema), null, 2))}</pre>` : ''}
        <h4>Responses</h4>
        <table><tbody>${Object.entries(op.responses || {}).map(([code, r]) => `
          <tr><td class="mono" style="width:70px"><span class="${code < 400 ? 'status-ok' : 'status-err'}">${code}</span></td><td class="small">${responseText(r)}</td></tr>`).join('')}
        </tbody></table>
      </div>
    </details>`;
}

function render() {
  const groups = new Map(spec.tags.map((t) => [t.name, { tag: t, ops: [] }]));
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const method of METHODS) {
      const op = item[method];
      if (!op) continue;
      const tag = (op.tags && op.tags[0]) || 'Other';
      if (!groups.has(tag)) groups.set(tag, { tag: { name: tag }, ops: [] });
      groups.get(tag).ops.push(renderOperation(path, method, op, item.parameters));
    }
  }
  document.getElementById('docs').innerHTML = [...groups.values()]
    .filter((g) => g.ops.length && (!activeTag || g.tag.name === activeTag))
    .map((g) => `
      <section style="margin-bottom:22px">
        <h3 style="margin-bottom:2px">${escapeHtml(g.tag.name)}</h3>
        <div class="small muted" style="margin-bottom:8px">${escapeHtml(g.tag.description || '')}</div>
        ${g.ops.join('')}
      </section>`).join('');
}

function renderTagFilter() {
  const box = document.getElementById('tag-filter');
  const names = ['', ...spec.tags.map((t) => t.name)];
  box.innerHTML = names.map((n) => `<button class="chip ${n === activeTag ? 'active' : ''}" data-tag="${escapeHtml(n)}">${n ? escapeHtml(n) : 'All'}</button>`).join('');
  box.querySelectorAll('.chip').forEach((chip) => chip.addEventListener('click', () => {
    activeTag = chip.dataset.tag;
    renderTagFilter();
    render();
  }));
}

async function init() {
  try {
    spec = await api.get('/docs/openapi.json');
    document.getElementById('title').textContent = `${spec.info.title} v${spec.info.version}`;
    document.getElementById('description').textContent = spec.info.description;
    renderTagFilter();
    render();
  } catch (err) {
    document.getElementById('docs').innerHTML = errorAlert(err);
  }
}

if (requireRole('admin')) init();
