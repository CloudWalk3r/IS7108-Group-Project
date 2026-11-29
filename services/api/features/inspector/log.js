/**
 * In-memory log of every web-service interaction, shown on the Inspector page:
 *   IN  - browser -> QuickBite REST API (JSON)
 *   OUT - QuickBite API -> registry / delivery (REST, JSON) / payment (SOAP, XML)
 * Sensitive values (card numbers, CVV, passwords, tokens, API keys) are masked before storing.
 */
const MAX_ENTRIES = 300;
const entries = [];
let sequence = 0;

const SENSITIVE_JSON_KEYS = new Set(['password', 'currentPassword', 'newPassword', 'cvv', 'token', 'apiKey']);

function maskCard(value) {
  const digits = String(value).replace(/\D/g, '');
  return digits.length >= 4 ? `**** **** **** ${digits.slice(-4)}` : '****';
}

function maskJson(value) {
  if (Array.isArray(value)) return value.map(maskJson);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_JSON_KEYS.has(key)) out[key] = '***';
      else if (key === 'cardNumber') out[key] = maskCard(val);
      else out[key] = maskJson(val);
    }
    return out;
  }
  return value;
}

function maskXml(xml) {
  if (typeof xml !== 'string') return xml;
  return xml
    .replace(/(<(?:\w+:)?cardNumber>)([^<]*)(<\/(?:\w+:)?cardNumber>)/g, (m, open, num, close) => open + maskCard(num) + close)
    .replace(/(<(?:\w+:)?cvv>)[^<]*(<\/(?:\w+:)?cvv>)/g, '$1***$2')
    .replace(/(<(?:\w+:)?apiKey>)[^<]*(<\/(?:\w+:)?apiKey>)/g, '$1***$2');
}

function mask(body, format) {
  if (format === 'XML') return maskXml(body);
  if (typeof body === 'string') return body;
  return maskJson(body);
}

function record(entry) {
  const item = {
    id: ++sequence,
    at: new Date().toISOString(),
    ...entry,
    requestBody: mask(entry.requestBody, entry.format),
    responseBody: mask(entry.responseBody, entry.format),
  };
  entries.push(item);
  if (entries.length > MAX_ENTRIES) entries.shift();
  return item;
}

function list(sinceId = 0) {
  return entries.filter((e) => e.id > sinceId);
}

function clear() {
  entries.length = 0;
}

module.exports = { record, list, clear, maskJson, maskXml };
