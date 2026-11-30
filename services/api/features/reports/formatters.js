/**
 * Serialisers that turn the same report object into XML or CSV,
 * so one endpoint can answer in JSON, XML or CSV (content negotiation).
 */

function escapeXml(value) {
  return String(value).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

/** "orders" -> "order", "categories" -> "category"; used to name list items. */
function singular(name) {
  if (name.endsWith('ies')) return `${name.slice(0, -3)}y`;
  if (name.endsWith('s')) return name.slice(0, -1);
  return `${name}Item`;
}

function toXmlNode(name, value, indent) {
  const pad = '  '.repeat(indent);
  if (value === null || value === undefined) return `${pad}<${name}/>`;
  if (Array.isArray(value)) {
    const items = value.map((item) => toXmlNode(singular(name), item, indent + 1)).join('\n');
    return value.length ? `${pad}<${name}>\n${items}\n${pad}</${name}>` : `${pad}<${name}/>`;
  }
  if (typeof value === 'object') {
    const children = Object.entries(value).map(([key, val]) => toXmlNode(key, val, indent + 1)).join('\n');
    return `${pad}<${name}>\n${children}\n${pad}</${name}>`;
  }
  return `${pad}<${name}>${escapeXml(value)}</${name}>`;
}

function toXml(rootName, data) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${toXmlNode(rootName, data, 0)}\n`;
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** columns: [{ key, label }] */
function toCsv(rows, columns) {
  const header = columns.map((c) => csvCell(c.label)).join(',');
  const lines = rows.map((row) => columns.map((c) => csvCell(row[c.key])).join(','));
  return [header, ...lines].join('\r\n') + '\r\n';
}

module.exports = { toXml, toCsv, escapeXml };
