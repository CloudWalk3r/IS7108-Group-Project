/**
 * Password hashing, JWT tokens and the login/role guards used by every feature.
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { jwtSecret, jwtExpiresIn } = require('../../../../shared/config');
const { HttpError } = require('../../../../shared/errors');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}

function issueToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, name: user.name }, jwtSecret, { expiresIn: jwtExpiresIn });
}

function publicUser(user) {
  const { passwordHash, ...rest } = user;
  return rest;
}

/** Express middleware: requires "Authorization: Bearer <JWT>" and attaches req.user. */
function requireAuth(req, res, next) {
  const header = req.get('Authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(new HttpError(401, 'Authentication required'));
  try {
    const payload = jwt.verify(token, jwtSecret);
    req.user = { id: payload.sub, role: payload.role, name: payload.name };
    next();
  } catch {
    next(new HttpError(401, 'Session expired or invalid token; please log in again'));
  }
}

/** Express middleware: allows only the given roles. Use after requireAuth. */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new HttpError(403, `Only ${roles.join(' or ')} users can perform this action`));
    }
    next();
  };
}

module.exports = { hashPassword, verifyPassword, issueToken, publicUser, requireAuth, requireRole };
