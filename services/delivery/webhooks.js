/**
 * Webhooks: instead of making the API poll for changes, the Delivery Service
 * POSTs a JSON event to the callbackUrl given when the delivery was created.
 * Each request is signed with HMAC-SHA256 (header X-QuickBite-Signature) so
 * the receiver can verify it really came from this service.
 */
const crypto = require('crypto');
const { webhookSecret } = require('../../shared/config');

const DISPATCH_INTERVAL_MS = 2000;
const MAX_ATTEMPTS = 5;

function sign(body) {
  return `sha256=${crypto.createHmac('sha256', webhookSecret).update(body).digest('hex')}`;
}

async function sendWebhook(delivery, status) {
  const body = JSON.stringify({
    event: 'delivery.status_changed',
    deliveryId: delivery.id,
    orderId: delivery.orderId,
    status,
    rider: delivery.rider,
    at: new Date().toISOString(),
  });
  try {
    const res = await fetch(delivery.callbackUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Event': 'delivery.status_changed',
        'X-QuickBite-Signature': sign(body),
      },
      body,
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Checks active deliveries every few seconds and sends one webhook per status change. */
function startWebhookDispatcher(store, trackingState, logPrefix) {
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      for (const delivery of store.all('deliveries')) {
        if (!delivery.callbackUrl) continue;
        const { status } = trackingState(delivery);
        if (status === delivery.notifiedStatus) continue;
        if (delivery.failedStatus === status && delivery.webhookAttempts >= MAX_ATTEMPTS) continue;

        const ok = await sendWebhook(delivery, status);
        if (ok) {
          store.update('deliveries', delivery.id, { notifiedStatus: status, webhookAttempts: 0, failedStatus: null });
          console.log(`${logPrefix} webhook sent: ${delivery.id} -> ${status}`);
        } else {
          const attempts = delivery.failedStatus === status ? (delivery.webhookAttempts || 0) + 1 : 1;
          store.update('deliveries', delivery.id, { failedStatus: status, webhookAttempts: attempts });
        }
      }
    } finally {
      running = false;
    }
  }, DISPATCH_INTERVAL_MS).unref();
}

module.exports = { sign, sendWebhook, startWebhookDispatcher };
