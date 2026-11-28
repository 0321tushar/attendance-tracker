import express from 'express';
import bcrypt from 'bcryptjs';
import { db, getSettingsMap } from '../db.js';
import { authenticate, signToken } from '../middleware/auth.js';

const router = express.Router();

function sanitizeUser(row) {
  if (!row) return null;
  const { password_hash, ...safe } = row;
  return safe;
}

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = db
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?)')
    .get(String(email).trim());

  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  if (user.status !== 'active') {
    return res.status(403).json({ error: 'Your account is deactivated. Contact your administrator.' });
  }

  const token = signToken(user);
  res.json({
    token,
    user: sanitizeUser(user),
    settings: getSettingsMap(),
  });
});

router.get('/me', authenticate, (req, res) => {
  res.json({
    user: req.user,
    settings: getSettingsMap(),
  });
});

router.post('/logout', authenticate, (_req, res) => {
  res.json({ ok: true, message: 'Signed out cleanly' });
});

export default router;
