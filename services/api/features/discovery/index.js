/**
 * Service discovery inside the API.
 *
 *   GET /api/services   services currently known to the Service Registry
 *
 * On start-up the API registers itself with the registry, like every other service.
 */
const express = require('express');
const { urls } = require('../../../../shared/config');
const { HttpError } = require('../../../../shared/errors');
const { registerWithRegistry } = require('../../../../shared/registryClient');
const discovery = require('./discovery');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    res.json(await discovery.listServices());
  } catch {
    throw new HttpError(503, 'Service Registry is unavailable');
  }
});

module.exports = {
  name: 'discovery',
  description: 'Service discovery through the Service Registry',
  routes: [{ path: '/api/services', router }],
  init() {
    registerWithRegistry({
      name: 'quickbite-api',
      url: `${urls.api}/api`,
      type: 'REST',
      description: 'QuickBite public REST API consumed by the website',
      endpoints: [{ openapi: `${urls.api}/api/docs/openapi.json` }],
    });
  },
};
