/**
 * End-to-end smoke test. Start the system first (npm start), then: npm run smoke
 *
 * Reads GET /api/features and only runs the sections whose features are
 * present, so it can be run after any member's commits.
 * Covers REST (every HTTP method), SOAP (every operation + faults), service
 * discovery, webhooks, content negotiation and validation/error handling.
 */
const crypto = require('crypto');

const BASE = process.env.API_URL || 'http://localhost:3000/api';
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'qb-webhook-secret-2026';
let passed = 0;
let failed = 0;
let skipped = 0;
let features = new Set();

async function api(method, path, { body, token, headers = {}, raw = false } = {}) {
  const allHeaders = { Accept: 'application/json', ...headers };
  if (body !== undefined) allHeaders['Content-Type'] = 'application/json';
  if (token) allHeaders.Authorization = `Bearer ${token}`;
  const payload = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
  const res = await fetch(BASE + path, { method, headers: allHeaders, body: payload });
  const text = await res.text();
  let data = text;
  if (!raw && text && (res.headers.get('content-type') || '').includes('json')) data = JSON.parse(text);
  return { status: res.status, data, type: res.headers.get('content-type') || '' };
}

function check(name, condition, info) {
  if (condition) {
    passed++;
    console.log(`  \x1b[32mPASS\x1b[0m ${name}`);
  } else {
    failed++;
    console.log(`  \x1b[31mFAIL\x1b[0m ${name}`, info !== undefined ? JSON.stringify(info).slice(0, 600) : '');
  }
}

/** Runs a section only when all of its features are loaded. */
async function section(title, required, fn) {
  const missing = required.filter((f) => !features.has(f));
  if (missing.length) {
    skipped++;
    console.log(`\n${title} \x1b[33m(skipped: needs ${missing.join(', ')})\x1b[0m`);
    return;
  }
  console.log(`\n${title}`);
  await fn();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const goodCard = { cardHolderName: 'Demo Customer', cardNumber: '4111 1111 1111 1111', expiryMonth: 12, expiryYear: new Date().getFullYear() + 2, cvv: '123' };
const orderBody = {
  restaurantId: 'r-kottu-corner',
  items: [{ menuItemId: 'm-kottu-corner-1', quantity: 2 }, { menuItemId: 'm-kottu-corner-5', quantity: 1 }],
  zoneId: 'col-03', address: '10 Test Lane, Colombo 03', customerName: 'Demo Customer', customerPhone: '+94 77 000 0002',
};

async function waitFor(fn, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last.done) return last;
    await sleep(700);
  }
  return last;
}

async function main() {
  console.log(`Smoke testing ${BASE}\n`);
  const health = await api('GET', '/health');
  check('API health', health.status === 200, health.data);
  const featureList = await api('GET', '/features');
  check('GET /api/features lists loaded features', featureList.status === 200 && Array.isArray(featureList.data.features), featureList.data);
  features = new Set((featureList.data.features || []).map((f) => f.name));
  console.log(`  features: ${[...features].join(', ') || '(none)'}`);

  const ctx = {};

  await section('Accounts (M1)', ['auth'], async () => {
    const customer = await api('POST', '/auth/login', { body: { email: 'customer@quickbite.lk', password: 'Customer@123' } });
    check('customer login returns JWT', customer.status === 200 && customer.data.token, customer.data);
    const admin = await api('POST', '/auth/login', { body: { email: 'admin@quickbite.lk', password: 'Admin@123' } });
    check('admin login returns JWT', admin.status === 200 && admin.data.user.role === 'admin', admin.data);
    const rider = await api('POST', '/auth/login', { body: { email: 'rider@quickbite.lk', password: 'Rider@123' } });
    check('rider login returns JWT', rider.status === 200 && rider.data.user.role === 'rider', rider.data);
    check('wrong password -> 401', (await api('POST', '/auth/login', { body: { email: 'customer@quickbite.lk', password: 'wrong' } })).status === 401);
    check('no token -> 401', (await api('GET', '/auth/me')).status === 401);
    ctx.ct = customer.data.token;
    ctx.at = admin.data.token;
    ctx.rt = rider.data.token;

    const email = `user${Date.now()}@example.com`;
    const reg = await api('POST', '/auth/register', { body: { name: 'New User', email, phone: '+94 77 555 1234', password: 'secret123' } });
    check('register -> 201', reg.status === 201, reg.data);
    ctx.nt = reg.data.token;
    check('duplicate email -> 409', (await api('POST', '/auth/register', { body: { name: 'New User', email, phone: '+94 77 555 1234', password: 'secret123' } })).status === 409);
    const regBad = await api('POST', '/auth/register', { body: { name: 'X', email: 'nope', phone: '1', password: 'short' } });
    check('invalid registration -> 400 with field details', regBad.status === 400 && regBad.data.details.length >= 4, regBad.data);

    const me = await api('GET', '/auth/me', { token: ctx.nt });
    check('GET /auth/me', me.status === 200 && me.data.user.email === email, me.data);
    const updated = await api('PUT', '/auth/me', { token: ctx.nt, body: { name: 'Renamed User', phone: '+94 77 555 9999' } });
    check('PUT /auth/me updates profile', updated.status === 200 && updated.data.user.name === 'Renamed User', updated.data);
    const wrong = await api('PUT', '/auth/password', { token: ctx.nt, body: { currentPassword: 'nope', newPassword: 'newsecret123' } });
    check('wrong current password -> 400 on currentPassword', wrong.status === 400 && wrong.data.details[0].field === 'currentPassword', wrong.data);
    check('PUT /auth/password -> 204', (await api('PUT', '/auth/password', { token: ctx.nt, body: { currentPassword: 'secret123', newPassword: 'newsecret123' } })).status === 204);
    check('login with new password', (await api('POST', '/auth/login', { body: { email, password: 'newsecret123' } })).status === 200);
  });

  await section('Inspector (M12)', ['inspector'], async () => {
    const docs = await api('GET', '/docs/openapi.json');
    check('OpenAPI document served', docs.status === 200 && docs.data.openapi, docs.status);
    check('DELETE /api/logs -> 204', (await api('DELETE', '/logs')).status === 204);
  });

  await section('Service discovery (M10)', ['discovery'], async () => {
    const expected = ['quickbite-api'];
    if (features.has('delivery')) expected.push('delivery-service');
    if (features.has('payments')) expected.push('payment-service');
    const result = await waitFor(async () => {
      const r = await api('GET', '/services');
      const up = r.data && r.data.services ? r.data.services.filter((s) => s.status === 'UP').map((s) => s.name) : [];
      return { done: expected.every((n) => up.includes(n)), up };
    });
    check(`${expected.join(', ')} registered and UP`, result.done, result.up);
  });

  await section('Restaurants (M2)', ['restaurants'], async () => {
    const list = await api('GET', '/restaurants');
    check('list restaurants', list.status === 200 && list.data.count >= 6);
    check('filter by cuisine', (await api('GET', '/restaurants?cuisine=Desserts')).data.restaurants.every((r) => r.cuisine === 'Desserts'));
    check('unknown restaurant -> 404', (await api('GET', '/restaurants/nope')).status === 404);
    const body = { name: 'Test Bistro', cuisine: 'Fusion', description: 'Smoke test', address: '1 Test Road, Colombo 05', phone: '+94 11 222 3333', lat: 6.889, lng: 79.865 };
    check('customer cannot create restaurant -> 403', (await api('POST', '/restaurants', { token: ctx.ct, body })).status === 403);
    const created = await api('POST', '/restaurants', { token: ctx.at, body });
    check('admin creates restaurant -> 201', created.status === 201, created.data);
    ctx.testRestaurant = created.data.restaurant.id;
    const put = await api('PUT', `/restaurants/${ctx.testRestaurant}`, { token: ctx.at, body: { ...body, name: 'Test Bistro Updated' } });
    check('PUT restaurant', put.status === 200 && put.data.restaurant.name === 'Test Bistro Updated');
  });

  await section('Menu (M3)', ['restaurants', 'menu'], async () => {
    check('search by dish name', (await api('GET', '/restaurants?search=kottu')).data.restaurants.some((r) => r.id === 'r-kottu-corner'));
    const detail = await api('GET', '/restaurants/r-kottu-corner');
    check('restaurant detail includes menu', detail.status === 200 && detail.data.menu.length > 0);
    const item = await api('POST', `/restaurants/${ctx.testRestaurant}/menu`, { token: ctx.at, body: { name: 'Test Dish', category: 'Mains', price: 990 } });
    check('POST menu item -> 201', item.status === 201, item.data);
    const patch = await api('PATCH', `/menu-items/${item.data.item.id}`, { token: ctx.at, body: { available: false } });
    check('PATCH menu item availability', patch.status === 200 && patch.data.item.available === false);
    check('invalid price -> 400', (await api('PATCH', `/menu-items/${item.data.item.id}`, { token: ctx.at, body: { price: -5 } })).status === 400);
    check('DELETE menu item -> 204', (await api('DELETE', `/menu-items/${item.data.item.id}`, { token: ctx.at })).status === 204);
  });

  if (ctx.testRestaurant) {
    check('DELETE restaurant -> 204', (await api('DELETE', `/restaurants/${ctx.testRestaurant}`, { token: ctx.at })).status === 204);
  }

  await section('Delivery service + rider API (M6)', ['delivery'], async () => {
    const zones = await api('GET', '/delivery/zones');
    check('zones from delivery service', zones.status === 200 && zones.data.zones.length > 5);
    const quote = await api('POST', '/delivery/quotes', { body: { restaurantId: 'r-kottu-corner', zoneId: 'col-03' } });
    check('delivery quote', quote.status === 200 && quote.data.quote.fee > 0, quote.data);
    check('customer cannot use rider API -> 403', (await api('GET', '/rider/deliveries', { token: ctx.ct })).status === 403);
    check('rider lists deliveries', (await api('GET', '/rider/deliveries', { token: ctx.rt })).status === 200);
  });

  await section('Promotions (M5)', ['promotions'], async () => {
    const ok = await api('POST', '/promotions/validate', { token: ctx.ct, body: { code: 'welcome10', subtotal: 3000 } });
    check('validate WELCOME10 -> discount', ok.status === 200 && ok.data.discount > 0, ok.data);
    check('expired code -> 400', (await api('POST', '/promotions/validate', { token: ctx.ct, body: { code: 'AVURUDU25', subtotal: 3000 } })).status === 400);
    check('unknown code -> 404', (await api('POST', '/promotions/validate', { token: ctx.ct, body: { code: 'NOPE', subtotal: 3000 } })).status === 404);
    check('customer cannot list promotions -> 403', (await api('GET', '/promotions', { token: ctx.ct })).status === 403);
    const code = `T${Date.now().toString().slice(-8)}`;
    const created = await api('POST', '/promotions', { token: ctx.at, body: { code, description: 'Smoke', type: 'FLAT', value: 100 } });
    check('admin creates promotion -> 201', created.status === 201, created.data);
    check('duplicate code -> 409', (await api('POST', '/promotions', { token: ctx.at, body: { code, description: 'Smoke', type: 'FLAT', value: 100 } })).status === 409);
    check('percent over 100 -> 400', (await api('POST', '/promotions', { token: ctx.at, body: { code: `${code}X`, description: 'Bad', type: 'PERCENT', value: 150 } })).status === 400);
    const patched = await api('PATCH', `/promotions/${created.data.promotion.id}`, { token: ctx.at, body: { active: false } });
    check('PATCH promotion', patched.status === 200 && patched.data.promotion.active === false, patched.data);
    check('DELETE promotion -> 204', (await api('DELETE', `/promotions/${created.data.promotion.id}`, { token: ctx.at })).status === 204);
  });

  await section('Checkout (M5)', ['checkout'], async () => {
    check('no token -> 401', (await api('GET', '/orders')).status === 401);
    check('order with missing fields -> 400', (await api('POST', '/orders', { token: ctx.ct, body: { restaurantId: 'r-kottu-corner' } })).status === 400);
    const far = await api('POST', '/orders', { token: ctx.ct, body: { ...orderBody, zoneId: 'kandy' } });
    check('order outside delivery range -> 422', far.status === 422, far.data);
    check('bad promo code -> 404', (await api('POST', '/orders', { token: ctx.ct, body: { ...orderBody, promoCode: 'NOPE' } })).status === 404);
    const order = await api('POST', '/orders', { token: ctx.ct, body: { ...orderBody, promoCode: 'WELCOME10' } });
    check('place order -> 201 PENDING_PAYMENT', order.status === 201 && order.data.order.status === 'PENDING_PAYMENT', order.data);
    const o = order.data.order;
    check('total = subtotal - discount + delivery fee', o.discount > 0 && o.total === o.subtotal - o.discount + o.deliveryFee, o);
    ctx.oid = o.id;
    check('list own orders', (await api('GET', '/orders', { token: ctx.ct })).data.orders.some((x) => x.id === ctx.oid));
    if (ctx.nt) check('other customer cannot see order -> 404', (await api('GET', `/orders/${ctx.oid}`, { token: ctx.nt })).status === 404);
  });

  await section('Payments over SOAP (M8 + M9)', ['payments'], async () => {
    const pay = (body) => api('POST', `/orders/${ctx.oid}/payment`, { token: ctx.ct, body });
    const invalid = await pay({ ...goodCard, cardNumber: '4111 1111 1111 1112' });
    check('invalid card -> SOAP Fault INVALID_CARD -> 400', invalid.status === 400 && invalid.data.details[0].code === 'INVALID_CARD', invalid.data);
    const expired = await pay({ ...goodCard, expiryYear: 2020 });
    check('expired card -> SOAP Fault CARD_EXPIRED -> 400', expired.status === 400 && expired.data.details[0].code === 'CARD_EXPIRED', expired.data);
    const declined = await pay({ ...goodCard, cardNumber: '4000 0000 0000 0002' });
    check('declined card -> 402 PAYMENT_FAILED', declined.status === 402 && declined.data.order.status === 'PAYMENT_FAILED', declined.data);
    const paid = await pay(goodCard);
    check('valid card -> CONFIRMED with rider', paid.status === 200 && paid.data.order.status === 'CONFIRMED' && paid.data.order.delivery.rider, paid.data);
    ctx.deliveryId = paid.data.order && paid.data.order.delivery && paid.data.order.delivery.id;
    check('pay twice -> 409', (await pay(goodCard)).status === 409);
    const status = await api('GET', `/orders/${ctx.oid}/payment`, { token: ctx.ct });
    check('SOAP GetPaymentStatus -> APPROVED', status.status === 200 && status.data.payment.status === 'APPROVED', status.data);

    const order2 = await api('POST', '/orders', { token: ctx.ct, body: orderBody });
    await api('POST', `/orders/${order2.data.order.id}/payment`, { token: ctx.ct, body: goodCard });
    const cancelled = await api('PATCH', `/orders/${order2.data.order.id}`, { token: ctx.ct, body: { status: 'CANCELLED', reason: 'Changed my mind' } });
    check('cancel -> CANCELLED and REFUNDED (SOAP RefundPayment)', cancelled.status === 200 && cancelled.data.order.status === 'CANCELLED' && cancelled.data.order.payment.status === 'REFUNDED', cancelled.data);
    check('cancel twice -> 409', (await api('PATCH', `/orders/${order2.data.order.id}`, { token: ctx.ct, body: { status: 'CANCELLED' } })).status === 409);
  });

  await section('Tracking + webhooks (M7)', ['tracking', 'payments'], async () => {
    const tracked = await api('GET', `/orders/${ctx.oid}/tracking`, { token: ctx.ct });
    check('live tracking pulled from delivery service', tracked.status === 200 && typeof tracked.data.order.delivery.progress === 'number', tracked.data);

    const forged = await api('POST', '/webhooks/delivery', { body: { event: 'delivery.status_changed', orderId: ctx.oid, status: 'DELIVERED' }, headers: { 'X-QuickBite-Signature': 'sha256=bad' } });
    check('webhook with bad signature -> 401', forged.status === 401, forged.data);
    const fakeBody = JSON.stringify({ event: 'delivery.status_changed', orderId: 'o-does-not-exist', status: 'DELIVERED' });
    const signature = `sha256=${crypto.createHmac('sha256', WEBHOOK_SECRET).update(fakeBody).digest('hex')}`;
    check('signed webhook for unknown order -> 404', (await api('POST', '/webhooks/delivery', { body: fakeBody, headers: { 'X-QuickBite-Signature': signature } })).status === 404);

    // The rider marks the delivery as delivered; the Delivery Service then pushes a webhook to the API.
    const delivered = await api('PATCH', `/rider/deliveries/${ctx.deliveryId}`, { token: ctx.rt, body: { status: 'DELIVERED' } });
    check('rider PATCH -> DELIVERED', delivered.status === 200 && delivered.data.delivery.status === 'DELIVERED', delivered.data);
    check('rider cannot move a delivery backwards -> 409', (await api('PATCH', `/rider/deliveries/${ctx.deliveryId}`, { token: ctx.rt, body: { status: 'PICKED_UP' } })).status === 409);
    const pushed = await waitFor(async () => {
      const r = await api('GET', `/orders/${ctx.oid}`, { token: ctx.ct });
      return { done: r.data.order && r.data.order.status === 'DELIVERED', status: r.data.order && r.data.order.status };
    });
    check('webhook moved the order to DELIVERED (no polling)', pushed.done, pushed);
  });

  await section('Notifications (M7)', ['notifications', 'payments'], async () => {
    const list = await api('GET', '/notifications', { token: ctx.ct });
    check('notifications created from order events', list.status === 200 && list.data.notifications.some((n) => n.orderId === ctx.oid), list.data);
    const first = list.data.notifications[0];
    if (first) {
      check('PATCH one notification read', (await api('PATCH', `/notifications/${first.id}`, { token: ctx.ct, body: { read: true } })).status === 200);
      check('DELETE notification -> 204', (await api('DELETE', `/notifications/${first.id}`, { token: ctx.ct })).status === 204);
    }
    const all = await api('PATCH', '/notifications', { token: ctx.ct, body: { read: true } });
    check('PATCH mark all read', all.status === 200 && all.data.unread === 0, all.data);
  });

  await section('Reviews (M4)', ['reviews'], async () => {
    const page = await api('GET', '/restaurants/r-kottu-corner/reviews?limit=2');
    check('paginated reviews', page.status === 200 && page.data.reviews.length <= 2 && page.data.total >= page.data.reviews.length, page.data);
    check('reviews of unknown restaurant -> 404', (await api('GET', '/restaurants/nope/reviews')).status === 404);
    if (ctx.nt) check('review without a delivered order -> 403', (await api('POST', '/restaurants/r-kottu-corner/reviews', { token: ctx.nt, body: { rating: 5, comment: 'Great food' } })).status === 403);

    if (features.has('tracking') && features.has('payments')) {
      // Remove a review left by an earlier smoke run so this one can post again.
      const all = await api('GET', '/restaurants/r-kottu-corner/reviews?limit=20');
      const me = await api('GET', '/auth/me', { token: ctx.ct });
      const mine = all.data.reviews.find((r) => r.userId === me.data.user.id);
      if (mine) await api('DELETE', `/reviews/${mine.id}`, { token: ctx.ct });

      check('invalid rating -> 400', (await api('POST', '/restaurants/r-kottu-corner/reviews', { token: ctx.ct, body: { rating: 9, comment: 'Too many stars' } })).status === 400);
      const posted = await api('POST', '/restaurants/r-kottu-corner/reviews', { token: ctx.ct, body: { rating: 5, comment: 'Smoke test: delicious kottu' } });
      check('review after delivery -> 201', posted.status === 201, posted.data);
      check('second review -> 409', (await api('POST', '/restaurants/r-kottu-corner/reviews', { token: ctx.ct, body: { rating: 4, comment: 'Again' } })).status === 409);
      const restaurant = await api('GET', '/restaurants/r-kottu-corner');
      check('restaurant reviewCount updated', restaurant.data.restaurant.reviewCount === all.data.total + (mine ? 0 : 1), restaurant.data.restaurant);
      if (ctx.nt) check('other user cannot delete review -> 403', (await api('DELETE', `/reviews/${posted.data.review.id}`, { token: ctx.nt })).status === 403);
    }
  });

  await section('Reports with content negotiation (M11)', ['reports'], async () => {
    check('customer cannot read reports -> 403', (await api('GET', '/reports/sales', { token: ctx.ct })).status === 403);
    const json = await api('GET', '/reports/sales', { token: ctx.at });
    check('sales report as JSON', json.status === 200 && json.type.includes('application/json') && typeof json.data.summary.grossSales === 'number', json.data);
    const xml = await api('GET', '/reports/sales', { token: ctx.at, headers: { Accept: 'application/xml' }, raw: true });
    check('Accept: application/xml -> XML', xml.status === 200 && xml.type.includes('xml') && xml.data.startsWith('<?xml') && xml.data.includes('<salesReport>'), xml.data.slice(0, 200));
    const csv = await api('GET', '/reports/sales?format=csv', { token: ctx.at, raw: true });
    check('?format=csv -> CSV', csv.status === 200 && csv.type.includes('text/csv') && csv.data.startsWith('Order ID,'), csv.data.slice(0, 200));
    check('unsupported Accept -> 406', (await api('GET', '/reports/sales', { token: ctx.at, headers: { Accept: 'image/png' } })).status === 406);
    check('bad date -> 400', (await api('GET', '/reports/sales?from=yesterday', { token: ctx.at })).status === 400);
    const rec = await api('GET', '/reports/reconciliation', { token: ctx.at });
    check('reconciliation against SOAP GetSettlementReport', rec.status === 200 && typeof rec.data.gateway.approvedCount === 'number' && Array.isArray(rec.data.differences), rec.data);
  });

  await section('Inspector log contents (M12)', ['inspector', 'payments'], async () => {
    const logs = await api('GET', '/logs');
    const text = JSON.stringify(logs.data);
    const soap = logs.data.entries.filter((e) => e.protocol === 'SOAP');
    check('SOAP request/response XML recorded', soap.length > 0 && soap[0].requestBody.includes('Envelope'), soap.length);
    check('card numbers masked', !text.includes('4111111111111111') && !text.includes('4111 1111 1111 1111'));
    check('passwords masked', !text.includes('Customer@123') && !text.includes('newsecret123'));
    if (features.has('tracking')) check('webhook from the delivery service recorded', logs.data.entries.some((e) => e.from === 'Delivery Service (webhook)'));
  });

  console.log(`\n${passed} passed, ${failed} failed, ${skipped} section(s) skipped`);
  // Not process.exit(): on Windows it can abort while fetch's keep-alive sockets are still closing.
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error('Smoke test crashed:', err.stack || err.message);
  process.exitCode = 1;
});
