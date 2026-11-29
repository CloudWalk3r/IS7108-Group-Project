const { HttpError } = require('./errors');

/**
 * Declarative validation for request bodies.
 *
 *   validate(req.body, {
 *     name: { type: 'string', required: true, min: 2, max: 80 },
 *     price: { type: 'number', required: true, min: 0 },
 *   });
 *
 * Throws HttpError(400) listing every failing field, otherwise returns
 * a new object containing only the declared fields (trimmed strings).
 */
function validate(body, schema, { partial = false } = {}) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }

  const errors = [];
  const clean = {};

  for (const [field, rule] of Object.entries(schema)) {
    let value = body[field];
    const missing = value === undefined || value === null || value === '';

    if (missing) {
      if (rule.required && !partial) errors.push({ field, message: `${field} is required` });
      continue;
    }

    if (rule.type === 'string') {
      if (typeof value !== 'string') {
        errors.push({ field, message: `${field} must be a string` });
        continue;
      }
      value = value.trim();
      if (rule.min !== undefined && value.length < rule.min) errors.push({ field, message: `${field} must be at least ${rule.min} characters` });
      if (rule.max !== undefined && value.length > rule.max) errors.push({ field, message: `${field} must be at most ${rule.max} characters` });
      if (rule.pattern && !rule.pattern.test(value)) errors.push({ field, message: rule.patternMessage || `${field} has an invalid format` });
      if (rule.enum && !rule.enum.includes(value)) errors.push({ field, message: `${field} must be one of: ${rule.enum.join(', ')}` });
    } else if (rule.type === 'number' || rule.type === 'integer') {
      if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) value = Number(value);
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        errors.push({ field, message: `${field} must be a number` });
        continue;
      }
      if (rule.type === 'integer' && !Number.isInteger(value)) errors.push({ field, message: `${field} must be a whole number` });
      if (rule.min !== undefined && value < rule.min) errors.push({ field, message: `${field} must be >= ${rule.min}` });
      if (rule.max !== undefined && value > rule.max) errors.push({ field, message: `${field} must be <= ${rule.max}` });
    } else if (rule.type === 'boolean') {
      if (typeof value !== 'boolean') {
        errors.push({ field, message: `${field} must be true or false` });
        continue;
      }
    } else if (rule.type === 'object') {
      if (typeof value !== 'object' || Array.isArray(value)) {
        errors.push({ field, message: `${field} must be an object` });
        continue;
      }
    } else if (rule.type === 'array') {
      if (!Array.isArray(value)) {
        errors.push({ field, message: `${field} must be an array` });
        continue;
      }
      if (rule.min !== undefined && value.length < rule.min) errors.push({ field, message: `${field} must contain at least ${rule.min} item(s)` });
      if (rule.max !== undefined && value.length > rule.max) errors.push({ field, message: `${field} must contain at most ${rule.max} items` });
    }

    clean[field] = value;
  }

  if (errors.length) throw new HttpError(400, 'Validation failed', errors);
  return clean;
}

module.exports = { validate };
