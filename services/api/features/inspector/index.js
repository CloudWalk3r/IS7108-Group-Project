/**
 * Service Inspector: records the request and response of every web-service
 * call so they can be shown on inspector.html.
 *
 *   GET    /api/logs?since=<id>       recorded entries newer than <id>
 *   DELETE /api/logs                  clear the log
 *   GET    /api/docs/openapi.json     OpenAPI description of the REST API
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const log = require('./log');
const { HttpError } = require('../../../../shared/errors');

const OPENAPI_FILE = path.join(__dirname, 'openapi.json');

// Endpoints that pages poll; logging them would flood the Inspector with its own traffic.
const NOT_LOGGED = ['/api/logs', '/api/services', '/api/features', '/api/notifications', '/api/docs'];

/** Records inbound REST calls from the browser. */
function inboundLogger(req, res, next) {
  const url = req.originalUrl;
  if (!url.startsWith('/api/') || NOT_LOGGED.some((p) => url.startsWith(p))) return next();

  const started = Date.now();
  const originalJson = res.json.bind(res);
  const originalSend = res.send.bind(res);
  let responseBody;
  res.json = (body) => {
    responseBody = body;
    return originalJson(body);
  };
  res.send = (body) => {
    if (responseBody === undefined && typeof body === 'string') responseBody = body;
    return originalSend(body);
  };

  res.on('finish', () => {
    log.record({
      direction: 'IN',
      protocol: 'REST',
      format: 'JSON',
      from: req.get('X-Webhook-Event') ? 'Delivery Service (webhook)' : 'Browser',
      to: 'QuickBite API',
      method: req.method,
      url,
      status: res.statusCode,
      durationMs: Date.now() - started,
      requestBody: req.body && Object.keys(req.body).length ? req.body : undefined,
      responseBody,
    });
  });
  next();
}

const router = express.Router();

router.get('/logs', (req, res) => {
  res.json({ entries: log.list(Number(req.query.since) || 0) });
});

router.delete('/logs', (req, res) => {
  log.clear();
  res.status(204).end();
});

router.get('/docs/openapi.json', (req, res) => {
  if (!fs.existsSync(OPENAPI_FILE)) throw new HttpError(404, 'OpenAPI document has not been added yet');
  res.type('application/json').send(fs.readFileSync(OPENAPI_FILE, 'utf8'));
});

module.exports = {
  name: 'inspector',
  description: 'Service Inspector: request/response log and API docs',
  middleware: inboundLogger,
  routes: [{ path: '/api', router }],
  init({ events }) {
    // Outbound calls are announced by the REST and SOAP clients on the event bus.
    events.on('interaction', (entry) => log.record(entry));
  },
};
