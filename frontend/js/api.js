/**
 * Client-side web-service layer. Every page talks to the QuickBite REST API
 * through apiRequest(), which sends JSON over HTTP with fetch() and parses
 * the JSON response (or the JSON error body) that comes back.
 */
const API_BASE = '/api';

class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details || [];
  }
}

const Auth = {
  get token() { return localStorage.getItem('qb_token'); },
  get user() {
    try { return JSON.parse(localStorage.getItem('qb_user')); } catch { return null; }
  },
  save({ token, user }) {
    localStorage.setItem('qb_token', token);
    localStorage.setItem('qb_user', JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem('qb_token');
    localStorage.removeItem('qb_user');
  },
  isAdmin() { return this.user && this.user.role === 'admin'; },
};

async function apiRequest(method, path, body) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (Auth.token) headers.Authorization = `Bearer ${Auth.token}`;

  let response;
  try {
    response = await fetch(API_BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the QuickBite server. Is it running?');
  }

  const data = response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && Auth.token) Auth.clear();
    const error = new ApiError(response.status, (data && data.error) || `Request failed (${response.status})`, data && data.details);
    error.body = data;
    throw error;
  }
  return data;
}

const api = {
  get: (path) => apiRequest('GET', path),
  post: (path, body) => apiRequest('POST', path, body),
  put: (path, body) => apiRequest('PUT', path, body),
  patch: (path, body) => apiRequest('PATCH', path, body),
  delete: (path) => apiRequest('DELETE', path),
};

/** Shopping cart kept in localStorage. A cart holds items from one restaurant only. */
const Cart = {
  get() {
    try { return JSON.parse(localStorage.getItem('qb_cart')) || { restaurant: null, items: [] }; } catch { return { restaurant: null, items: [] }; }
  },
  save(cart) {
    localStorage.setItem('qb_cart', JSON.stringify(cart));
    document.dispatchEvent(new CustomEvent('cart:changed'));
  },
  add(restaurant, item) {
    let cart = this.get();
    if (cart.restaurant && cart.restaurant.id !== restaurant.id) {
      if (!confirm(`Your cart has items from ${cart.restaurant.name}. Start a new cart from ${restaurant.name}?`)) return false;
      cart = { restaurant: null, items: [] };
    }
    cart.restaurant = { id: restaurant.id, name: restaurant.name };
    const line = cart.items.find((l) => l.menuItemId === item.id);
    if (line) line.quantity = Math.min(20, line.quantity + 1);
    else cart.items.push({ menuItemId: item.id, name: item.name, price: item.price, quantity: 1 });
    this.save(cart);
    return true;
  },
  setQuantity(menuItemId, quantity) {
    const cart = this.get();
    cart.items = cart.items
      .map((l) => (l.menuItemId === menuItemId ? { ...l, quantity: Math.min(20, quantity) } : l))
      .filter((l) => l.quantity > 0);
    if (!cart.items.length) cart.restaurant = null;
    this.save(cart);
  },
  clear() { this.save({ restaurant: null, items: [] }); },
  count() { return this.get().items.reduce((n, l) => n + l.quantity, 0); },
  subtotal() { return this.get().items.reduce((n, l) => n + l.price * l.quantity, 0); },
};

/* ---------- Formatting helpers ---------- */
const money = (amount) => `LKR ${Number(amount).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatDate = (iso) => new Date(iso).toLocaleString('en-LK', { dateStyle: 'medium', timeStyle: 'short' });

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const STATUS_STYLES = {
  PENDING_PAYMENT: ['yellow', 'Awaiting payment'],
  PAYMENT_FAILED: ['red', 'Payment failed'],
  CONFIRMED: ['blue', 'Confirmed'],
  PICKED_UP: ['orange', 'Picked up'],
  ON_THE_WAY: ['orange', 'On the way'],
  DELIVERED: ['green', 'Delivered'],
  CANCELLED: ['gray', 'Cancelled'],
  APPROVED: ['green', 'Approved'],
  DECLINED: ['red', 'Declined'],
  REFUNDED: ['gray', 'Refunded'],
};

function statusBadge(status) {
  const [color, label] = STATUS_STYLES[status] || ['gray', status];
  return `<span class="badge ${color}">${escapeHtml(label)}</span>`;
}

/** Renders an ApiError (including per-field validation details) as an alert box. */
function errorAlert(error) {
  const details = (error.details || []).filter((d) => d.message && d.message !== error.message);
  const list = details.length ? `<ul>${details.map((d) => `<li>${escapeHtml(d.message)}</li>`).join('')}</ul>` : '';
  return `<div class="alert error"><strong>${escapeHtml(error.message)}</strong>${list}</div>`;
}

/** Marks inputs whose name matches a validation error field. */
function showFieldErrors(form, error) {
  form.querySelectorAll('.invalid').forEach((el) => el.classList.remove('invalid'));
  form.querySelectorAll('.field-error').forEach((el) => el.remove());
  for (const detail of error.details || []) {
    const input = form.querySelector(`[name="${detail.field}"]`);
    if (!input) continue;
    input.classList.add('invalid');
    const msg = document.createElement('div');
    msg.className = 'field-error';
    msg.textContent = detail.message;
    input.insertAdjacentElement('afterend', msg);
  }
}
