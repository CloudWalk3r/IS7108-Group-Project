const express = require('express');
const db = require('../../db');
const { validate } = require('../../../../shared/validate');
const { HttpError } = require('../../../../shared/errors');
const { hashPassword, verifyPassword, issueToken, publicUser, requireAuth } = require('./security');

const router = express.Router();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9 ]{9,15}$/;

function checkPasswordStrength(password, field = 'password') {
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new HttpError(400, 'Validation failed', [{ field, message: `${field} must contain letters and numbers` }]);
  }
}

// POST /api/auth/register -> 201 { token, user }
router.post('/register', (req, res) => {
  const body = validate(req.body, {
    name: { type: 'string', required: true, min: 2, max: 80 },
    email: { type: 'string', required: true, max: 120, pattern: EMAIL, patternMessage: 'email is not a valid email address' },
    phone: { type: 'string', required: true, pattern: PHONE, patternMessage: 'phone must be 9-15 digits, e.g. +94 77 123 4567' },
    password: { type: 'string', required: true, min: 8, max: 100 },
  });
  checkPasswordStrength(body.password);

  const email = body.email.toLowerCase();
  if (db.findOne('users', (u) => u.email === email)) throw new HttpError(409, 'An account with this email already exists');

  const user = db.insert('users', {
    name: body.name,
    email,
    phone: body.phone,
    role: 'customer',
    passwordHash: hashPassword(body.password),
  }, 'u-');

  res.status(201).json({ token: issueToken(user), user: publicUser(user) });
});

// POST /api/auth/login -> 200 { token, user }
router.post('/login', (req, res) => {
  const body = validate(req.body, {
    email: { type: 'string', required: true },
    password: { type: 'string', required: true },
  });
  const user = db.findOne('users', (u) => u.email === body.email.toLowerCase());
  if (!user || !verifyPassword(body.password, user.passwordHash)) throw new HttpError(401, 'Incorrect email or password');
  res.json({ token: issueToken(user), user: publicUser(user) });
});

// GET /api/auth/me -> 200 { user }
router.get('/me', requireAuth, (req, res) => {
  const user = db.get('users', req.user.id);
  if (!user) throw new HttpError(404, 'User no longer exists');
  res.json({ user: publicUser(user) });
});

// PUT /api/auth/me { name, phone } -> 200 { user, token }
router.put('/me', requireAuth, (req, res) => {
  const body = validate(req.body, {
    name: { type: 'string', required: true, min: 2, max: 80 },
    phone: { type: 'string', required: true, pattern: PHONE, patternMessage: 'phone must be 9-15 digits, e.g. +94 77 123 4567' },
  });
  const user = db.update('users', req.user.id, body);
  if (!user) throw new HttpError(404, 'User no longer exists');
  // The name is inside the token, so issue a fresh one.
  res.json({ user: publicUser(user), token: issueToken(user) });
});

// PUT /api/auth/password { currentPassword, newPassword } -> 204
router.put('/password', requireAuth, (req, res) => {
  const body = validate(req.body, {
    currentPassword: { type: 'string', required: true },
    newPassword: { type: 'string', required: true, min: 8, max: 100 },
  });
  checkPasswordStrength(body.newPassword, 'newPassword');
  const user = db.get('users', req.user.id);
  if (!user) throw new HttpError(404, 'User no longer exists');
  if (!verifyPassword(body.currentPassword, user.passwordHash)) {
    throw new HttpError(400, 'Validation failed', [{ field: 'currentPassword', message: 'Current password is incorrect' }]);
  }
  db.update('users', user.id, { passwordHash: hashPassword(body.newPassword) });
  res.status(204).end();
});

module.exports = router;
