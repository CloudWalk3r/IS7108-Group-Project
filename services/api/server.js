/**
 * QuickBite API + website (core)
 *
 * Serves the website (frontend/) and the REST API under /api.
 * Every feature lives in services/api/features/<name>/index.js and exports:
 *
 *   {
 *     name: 'checkout',
 *     description: 'Cart and order placement',
 *     requires: ['restaurants', 'menu'],          // other features it needs
 *     routes: [{ path: '/api/orders', router }],  // Express routers to mount
 *     middleware: (req, res, next) => {},         // optional, runs before all routes
 *     seed: (db) => {},                           // optional, creates sample data
 *     init: ({ app, db, events }) => {},          // optional, runs once at start-up
 *   }
 *
 * Features are discovered automatically. A feature whose files or required
 * features are missing is skipped with a warning, so the app keeps running
 * while the team adds features one commit at a time.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const { ports, urls } = require('../../shared/config');
const { notFound, errorHandler } = require('../../shared/errors');
const events = require('../../shared/events');
const db = require('./db');

const FEATURES_DIR = path.join(__dirname, 'features');

function discoverFeatures() {
  if (!fs.existsSync(FEATURES_DIR)) return { candidates: [], skipped: [] };
  const candidates = [];
  const skipped = [];

  for (const entry of fs.readdirSync(FEATURES_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory() || !fs.existsSync(path.join(FEATURES_DIR, entry.name, 'index.js'))) continue;
    try {
      const feature = require(path.join(FEATURES_DIR, entry.name));
      candidates.push({ requires: [], routes: [], ...feature, name: feature.name || entry.name });
    } catch (err) {
      const reason = err.code === 'MODULE_NOT_FOUND' ? `a file it needs is missing (${err.message.split('\n')[0]})` : err.message;
      skipped.push({ name: entry.name, reason });
    }
  }
  return { candidates, skipped };
}

/** Keeps only features whose requirements are met, in dependency order. */
function resolveOrder(candidates) {
  const loaded = [];
  const names = new Set();
  let pending = [...candidates];
  let progress = true;

  while (pending.length && progress) {
    progress = false;
    for (const feature of [...pending]) {
      if (feature.requires.every((dep) => names.has(dep))) {
        loaded.push(feature);
        names.add(feature.name);
        pending = pending.filter((f) => f !== feature);
        progress = true;
      }
    }
  }

  const skipped = pending.map((f) => ({
    name: f.name,
    reason: `needs feature(s): ${f.requires.filter((dep) => !names.has(dep)).join(', ')}`,
  }));
  return { loaded, skipped };
}

const app = express();
// rawBody is kept so features can verify signed requests (e.g. webhooks).
app.use(express.json({ limit: '100kb', verify: (req, res, buf) => { req.rawBody = buf; } }));

const discovered = discoverFeatures();
const { loaded, skipped: unresolved } = resolveOrder(discovered.candidates);
const skipped = [...discovered.skipped, ...unresolved];

for (const feature of loaded) if (feature.seed) feature.seed(db);
for (const feature of loaded) if (feature.middleware) app.use(feature.middleware);

app.get('/api/health', (req, res) => res.json({ status: 'UP', service: 'quickbite-api' }));
app.get('/api/features', (req, res) => {
  res.json({
    features: loaded.map((f) => ({ name: f.name, description: f.description || '' })),
    skipped,
  });
});

for (const feature of loaded) {
  for (const route of feature.routes) app.use(route.path, route.router);
}

app.use('/api', notFound);

const FRONTEND_DIR = path.join(__dirname, '..', '..', 'frontend');
// The home page belongs to the restaurants feature; until it is in the project, send visitors to their profile.
app.get(['/', '/index.html'], (req, res, next) => (fs.existsSync(path.join(FRONTEND_DIR, 'index.html')) ? next() : res.redirect('/profile.html')));
app.use(express.static(FRONTEND_DIR));
app.use(notFound);
app.use(errorHandler);

app.listen(ports.api, () => {
  console.log(`[api] QuickBite website + REST API on ${urls.api}`);
  console.log(`[api] features loaded: ${loaded.map((f) => f.name).join(', ') || 'none'}`);
  for (const s of skipped) console.warn(`[api] feature '${s.name}' skipped: ${s.reason}`);
  for (const feature of loaded) if (feature.init) feature.init({ app, db, events });
});
