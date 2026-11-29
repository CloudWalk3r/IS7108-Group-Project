const path = require('path');

const HOST = process.env.HOST || 'localhost';

const ports = {
  api: Number(process.env.API_PORT || 3000),
  registry: Number(process.env.REGISTRY_PORT || 4000),
  payment: Number(process.env.PAYMENT_PORT || 4100),
  delivery: Number(process.env.DELIVERY_PORT || 4200),
};

module.exports = {
  HOST,
  ports,
  urls: {
    api: `http://${HOST}:${ports.api}`,
    registry: process.env.REGISTRY_URL || `http://${HOST}:${ports.registry}`,
    payment: `http://${HOST}:${ports.payment}`,
    delivery: `http://${HOST}:${ports.delivery}`,
  },
  dataDir: process.env.DATA_DIR || path.join(__dirname, '..', 'data'),
  jwtSecret: process.env.JWT_SECRET || 'quickbite-dev-secret-change-me',
  jwtExpiresIn: '8h',
  // Credentials the web app sends in the SOAP <AuthHeader> to the payment gateway.
  paymentMerchant: {
    merchantId: process.env.PAYMENT_MERCHANT_ID || 'QUICKBITE-001',
    apiKey: process.env.PAYMENT_API_KEY || 'qb-merchant-key-2026',
  },
  // Shared secret used to sign delivery webhooks (HMAC-SHA256).
  webhookSecret: process.env.WEBHOOK_SECRET || 'qb-webhook-secret-2026',
  // A service is considered dead if it has not sent a heartbeat within this window.
  registryTtlMs: 30_000,
  heartbeatIntervalMs: 10_000,
};
