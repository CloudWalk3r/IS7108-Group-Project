/**
 * Service Registry (service discovery)
 *
 * Every service registers itself here on start-up (POST), keeps its entry
 * alive with heartbeats (PUT) and removes it on shutdown (DELETE).
 * Consumers look services up by logical name (GET) instead of hard-coding URLs.
 * Entries that miss heartbeats for longer than the TTL are treated as down.
 */
const express = require('express');
const crypto = require('crypto');
const { ports, registryTtlMs } = require('../../shared/config');
const { validate } = require('../../shared/validate');
const { HttpError, notFound, errorHandler } = require('../../shared/errors');

const app = express();
app.use(express.json());

// In-memory: registrations are rebuilt from heartbeats if the registry restarts.
const instances = new Map();

function isAlive(instance) {
  return Date.now() - instance.lastHeartbeat <= registryTtlMs;
}

function view(instance) {
  return {
    ...instance,
    status: isAlive(instance) ? 'UP' : 'DOWN',
    lastHeartbeat: new Date(instance.lastHeartbeat).toISOString(),
    registeredAt: new Date(instance.registeredAt).toISOString(),
  };
}

// Register (or re-register) a service instance.
app.post('/registry/services', (req, res) => {
  const body = validate(req.body, {
    name: { type: 'string', required: true, min: 2, max: 50, pattern: /^[a-z0-9-]+$/, patternMessage: 'name must be lowercase letters, digits or dashes' },
    url: { type: 'string', required: true, pattern: /^https?:\/\/.+/, patternMessage: 'url must be an http(s) URL' },
    type: { type: 'string', required: true, enum: ['REST', 'SOAP', 'WEB'] },
    description: { type: 'string', max: 200 },
    endpoints: { type: 'array' },
  });

  // Same name + url means the same instance restarting; replace its old entry.
  for (const [id, existing] of instances) {
    if (existing.name === body.name && existing.url === body.url) instances.delete(id);
  }

  const now = Date.now();
  const instance = {
    id: `${body.name}-${crypto.randomBytes(3).toString('hex')}`,
    ...body,
    endpoints: body.endpoints || [],
    registeredAt: now,
    lastHeartbeat: now,
  };
  instances.set(instance.id, instance);
  console.log(`[registry] registered ${instance.id} -> ${instance.url}`);
  res.status(201).location(`/registry/services/${instance.id}`).json({ instance: view(instance) });
});

// List all instances, optionally filtered: ?name=payment-service&status=UP
app.get('/registry/services', (req, res) => {
  let list = [...instances.values()].map(view);
  if (req.query.name) list = list.filter((i) => i.name === req.query.name);
  if (req.query.status) list = list.filter((i) => i.status === String(req.query.status).toUpperCase());
  res.json({ count: list.length, services: list });
});

// Discovery: resolve a logical name to one healthy instance.
app.get('/registry/lookup/:name', (req, res) => {
  const healthy = [...instances.values()].filter((i) => i.name === req.params.name && isAlive(i));
  if (!healthy.length) throw new HttpError(404, `No healthy instance of '${req.params.name}' is registered`);
  // Random choice gives simple client-side load balancing when several instances exist.
  const chosen = healthy[Math.floor(Math.random() * healthy.length)];
  res.json({ instance: view(chosen) });
});

app.get('/registry/services/:id', (req, res) => {
  const instance = instances.get(req.params.id);
  if (!instance) throw new HttpError(404, 'Service instance not found');
  res.json({ instance: view(instance) });
});

app.put('/registry/services/:id/heartbeat', (req, res) => {
  const instance = instances.get(req.params.id);
  if (!instance) throw new HttpError(404, 'Service instance not found; register again');
  instance.lastHeartbeat = Date.now();
  res.json({ instance: view(instance) });
});

app.delete('/registry/services/:id', (req, res) => {
  if (!instances.delete(req.params.id)) throw new HttpError(404, 'Service instance not found');
  console.log(`[registry] deregistered ${req.params.id}`);
  res.status(204).end();
});

app.get('/health', (req, res) => res.json({ status: 'UP', service: 'service-registry' }));

app.use(notFound);
app.use(errorHandler);

// Forget instances that have been dead for a long time.
setInterval(() => {
  for (const [id, instance] of instances) {
    if (Date.now() - instance.lastHeartbeat > registryTtlMs * 10) instances.delete(id);
  }
}, registryTtlMs).unref();

app.listen(ports.registry, () => {
  console.log(`[registry] Service Registry listening on http://localhost:${ports.registry}`);
});
