/**
 * Service discovery client. Asks the Service Registry where a service lives
 * instead of hard-coding its URL. Lookups are cached briefly; the cache is
 * dropped when a call to the service fails so the next call re-discovers it
 * (and can land on another healthy instance).
 */
const { urls } = require('../../../../shared/config');
const { HttpError } = require('../../../../shared/errors');
const { callRest } = require('./restClient');

const CACHE_TTL_MS = 15_000;
const cache = new Map();

async function resolve(serviceName) {
  const cached = cache.get(serviceName);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.instance;

  let result;
  try {
    result = await callRest('Service Registry', 'GET', `${urls.registry}/registry/lookup/${serviceName}`);
  } catch {
    throw new HttpError(503, 'Service Registry is unavailable, so services cannot be discovered');
  }
  if (!result.ok) throw new HttpError(503, `${serviceName} is not available right now (not registered or not healthy)`);

  const { instance } = result.data;
  cache.set(serviceName, { instance, at: Date.now() });
  return instance;
}

function invalidate(serviceName) {
  cache.delete(serviceName);
}

// Polled by the Services page, so it is deliberately not announced to the Inspector.
async function listServices() {
  const res = await fetch(`${urls.registry}/registry/services`, { signal: AbortSignal.timeout(3000) });
  return res.json();
}

module.exports = { resolve, invalidate, listServices };
