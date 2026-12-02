/**
 * Thin wrapper around fetch() used for every outbound REST call.
 * Sends/receives JSON, announces the exchange on the event bus (the Inspector
 * records it) and turns network failures into a 503 with a clear message.
 */
const events = require('../../../../shared/events');
const { HttpError } = require('../../../../shared/errors');

async function callRest(serviceName, method, url, body, extraHeaders = {}) {
  const started = Date.now();
  const options = { method, headers: { Accept: 'application/json', ...extraHeaders } };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const announce = (status, responseBody) => events.emit('interaction', {
    direction: 'OUT', protocol: 'REST', format: 'JSON', from: 'QuickBite API', to: serviceName,
    method, url, status, durationMs: Date.now() - started, requestBody: body, responseBody,
  });

  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(5000) });
  } catch (err) {
    announce(0, { error: err.message });
    const error = new HttpError(503, `${serviceName} is unavailable. Please try again shortly.`);
    error.cause = err;
    error.unreachable = true;
    throw error;
  }

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = text;
  }
  announce(res.status, data);
  return { status: res.status, ok: res.ok, data };
}

module.exports = { callRest };
