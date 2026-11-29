const { urls, heartbeatIntervalMs } = require('./config');

/**
 * Registers a service with the Service Registry and keeps it alive with
 * heartbeats. If the registry is not up yet, it keeps retrying, so services
 * can be started in any order.
 */
function registerWithRegistry({ name, url, type, description, endpoints }) {
  let instanceId = null;
  let stopped = false;

  async function register() {
    const res = await fetch(`${urls.registry}/registry/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, url, type, description, endpoints }),
    });
    if (!res.ok) throw new Error(`Registry responded ${res.status}`);
    const body = await res.json();
    instanceId = body.instance.id;
    console.log(`[${name}] registered with registry as ${instanceId}`);
  }

  async function heartbeat() {
    if (stopped) return;
    try {
      if (!instanceId) return await register();
      const res = await fetch(`${urls.registry}/registry/services/${instanceId}/heartbeat`, { method: 'PUT' });
      // Registry restarted or expired us: register again.
      if (res.status === 404) {
        instanceId = null;
        await register();
      }
    } catch (err) {
      if (instanceId) console.warn(`[${name}] registry unreachable (${err.message}); will retry`);
      instanceId = null;
    }
  }

  async function deregister() {
    stopped = true;
    clearInterval(timer);
    if (!instanceId) return;
    try {
      await fetch(`${urls.registry}/registry/services/${instanceId}`, { method: 'DELETE' });
    } catch {
      // Registry already gone; nothing to clean up.
    }
  }

  const timer = setInterval(heartbeat, heartbeatIntervalMs);
  heartbeat();

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, async () => {
      await deregister();
      process.exit(0);
    });
  }

  return { deregister };
}

module.exports = { registerWithRegistry };
