/**
 * Shared page chrome (core): header/navigation, admin sub-menu, optional widgets,
 * toasts and login guards. Navigation is built from GET /api/features, so links
 * only appear for features that exist in the project.
 */
const PAGES = [
  { href: 'index.html', label: 'Restaurants', feature: 'restaurants' },
  { href: 'orders.html', label: 'My Orders', feature: 'checkout', login: true },
  { href: 'rider.html', label: 'Rider', feature: 'delivery', roles: ['rider', 'admin'] },
  { href: 'admin', label: 'Admin', roles: ['admin'] },
];

// Developer tools (registry, traffic inspector, API docs) are admin tabs, not public pages.
const ADMIN_PAGES = [
  { href: 'admin-restaurants.html', label: 'Restaurants', feature: 'restaurants' },
  { href: 'admin-menu.html', label: 'Menu', feature: 'menu' },
  { href: 'admin-promotions.html', label: 'Promotions', feature: 'promotions' },
  { href: 'admin-orders.html', label: 'Orders', feature: 'payments' },
  { href: 'admin-reports.html', label: 'Reports', feature: 'reports' },
  { href: 'services.html', label: 'Services', feature: 'discovery' },
  { href: 'inspector.html', label: 'Inspector', feature: 'inspector' },
  { href: 'api-docs.html', label: 'API Docs', feature: 'inspector' },
];

// Optional UI pieces owned by other features; loaded only when the feature exists.
const WIDGETS = [
  { feature: 'reviews', script: 'js/widgets/reviews.js' },
  { feature: 'notifications', script: 'js/widgets/notifications-bell.js' },
];

const Features = {
  names: new Set(),
  ready: fetch('/api/features')
    .then((res) => res.json())
    .then((data) => {
      Features.names = new Set(data.features.map((f) => f.name));
      return Features.names;
    })
    .catch(() => Features.names),
  has(name) {
    return this.names.has(name);
  },
};

function pageAllowed(page) {
  const user = Auth.user;
  if (page.feature && !Features.has(page.feature)) return false;
  if (page.login && !user) return false;
  if (page.roles && (!user || !page.roles.includes(user.role))) return false;
  return true;
}

function availableAdminPages() {
  return ADMIN_PAGES.filter((p) => Features.has(p.feature));
}

function renderHeader() {
  const header = document.getElementById('site-header');
  if (!header) return;
  const current = location.pathname.split('/').pop() || 'index.html';
  const user = Auth.user;

  const links = PAGES.filter(pageAllowed).map((page) => {
    if (page.href !== 'admin') return { ...page, active: current === page.href };
    const adminPages = availableAdminPages();
    if (!adminPages.length) return null;
    return { href: adminPages[0].href, label: page.label, active: adminPages.some((p) => p.href === current) };
  }).filter(Boolean);

  header.className = 'site-header';
  header.innerHTML = `
    <div class="container">
      <a class="brand" href="index.html">🛵 Quick<span>Bite</span></a>
      <nav class="nav">
        ${links.map((l) => `<a href="${l.href}" class="${l.active ? 'active' : ''}">${l.label}</a>`).join('')}
      </nav>
      <div class="header-actions">
        ${user ? '<span data-widget="notifications"></span>' : ''}
        ${Features.has('checkout') ? `<a class="cart-link" href="cart.html">Cart<span class="cart-count" id="cart-count">${Cart.count()}</span></a>` : ''}
        ${user
          ? `<a class="user-chip" href="profile.html">Hi, ${escapeHtml(user.name.split(' ')[0])}</a><button class="btn small secondary" id="logout-btn">Log out</button>`
          : `<a class="btn small" href="login.html?next=${encodeURIComponent(location.pathname + location.search)}">Log in</a>`}
      </div>
    </div>`;

  const logout = document.getElementById('logout-btn');
  if (logout) {
    logout.addEventListener('click', () => {
      Auth.clear();
      location.href = 'index.html';
    });
  }
  scanWidgets();
}

function renderAdminNav() {
  const nav = document.getElementById('admin-nav');
  if (!nav) return;
  const current = location.pathname.split('/').pop();
  nav.className = 'tabs';
  nav.innerHTML = availableAdminPages()
    .map((p) => `<a class="tab ${p.href === current ? 'active' : ''}" href="${p.href}">${p.label}</a>`)
    .join('');
}

function loadWidgets() {
  for (const widget of WIDGETS) {
    if (!Features.has(widget.feature)) continue;
    const script = document.createElement('script');
    script.src = widget.script;
    document.body.appendChild(script);
  }
}

/** Pages call this after rendering new data-widget placeholders. */
function scanWidgets() {
  document.dispatchEvent(new CustomEvent('widgets:scan'));
}

document.addEventListener('cart:changed', () => {
  const badge = document.getElementById('cart-count');
  if (badge) badge.textContent = Cart.count();
});

function toast(message, type = '') {
  let area = document.querySelector('.toast-area');
  if (!area) {
    area = document.createElement('div');
    area.className = 'toast-area';
    document.body.appendChild(area);
  }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  area.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

/** Redirects to the login page when nobody is logged in. Returns false if redirected. */
function requireLogin() {
  if (Auth.token) return true;
  location.href = `login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
  return false;
}

/** Like requireLogin, but also checks the user's role. */
function requireRole(...roles) {
  if (!requireLogin()) return false;
  if (roles.includes(Auth.user.role)) return true;
  document.querySelector('main').innerHTML = '<div class="alert error">You do not have permission to view this page.</div>';
  return false;
}

function queryParam(name) {
  return new URLSearchParams(location.search).get(name);
}

/* ---------- Modal forms (used by the admin pages) ---------- */

/**
 * Opens a modal form. onSubmit(form) may throw an ApiError; it is shown in
 * the modal and the matching inputs are highlighted. The modal closes on success.
 */
function formModal(title, fieldsHtml, onSubmit) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <form class="modal" novalidate>
      <div class="row between"><h3>${escapeHtml(title)}</h3><button type="button" class="btn small secondary" data-close>✕</button></div>
      <div class="modal-error"></div>
      <div class="form-grid">${fieldsHtml}</div>
      <div class="row" style="justify-content:flex-end;margin-top:8px">
        <button type="button" class="btn secondary" data-close>Cancel</button>
        <button type="submit" class="btn">Save</button>
      </div>
    </form>`;
  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();
  backdrop.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));

  const form = backdrop.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    try {
      await onSubmit(form);
      close();
    } catch (err) {
      form.querySelector('.modal-error').innerHTML = errorAlert(err);
      showFieldErrors(form, err);
      button.disabled = false;
    }
  });
}

function formField(name, label, value = '', { type = 'text', full = false, step, placeholder = '' } = {}) {
  return `
    <div class="field ${full ? 'full' : ''}">
      <label for="f-${name}">${label}</label>
      <input id="f-${name}" name="${name}" type="${type}" ${step ? `step="${step}"` : ''} placeholder="${escapeHtml(placeholder)}" value="${escapeHtml(value ?? '')}">
    </div>`;
}

function formSelect(name, label, options, selected) {
  return `
    <div class="field">
      <label for="f-${name}">${label}</label>
      <select id="f-${name}" name="${name}">${options.map(([value, text]) => `<option value="${escapeHtml(value)}" ${value === selected ? 'selected' : ''}>${escapeHtml(text)}</option>`).join('')}</select>
    </div>`;
}

function formCheckbox(name, label, checked) {
  return `<div class="field"><label class="checkbox"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}> ${label}</label></div>`;
}

/** Converts a form to a JSON body: numeric fields become numbers, empty fields are dropped. */
function formBody(form, { numbers = [], checkboxes = [] } = {}) {
  const data = new FormData(form);
  const body = {};
  for (const [key, value] of data.entries()) {
    if (checkboxes.includes(key)) continue;
    if (value === '') continue;
    body[key] = numbers.includes(key) ? Number(value) : value;
  }
  for (const key of checkboxes) body[key] = data.get(key) === 'on';
  return body;
}

Features.ready.then(() => {
  renderHeader();
  renderAdminNav();
  loadWidgets();
});
