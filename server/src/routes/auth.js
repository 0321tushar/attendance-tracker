import express from 'express';
import bcrypt from 'bcryptjs';
import { db, getSettingsMap } from '../db.js';
import { authenticate, signToken } from '../middleware/auth.js';
import { isValidCoord, reverseGeocode } from '../utils/geo.js';
import { formatLocalDate, determineCheckInStatus } from '../utils/date.js';

const router = express.Router();

function sanitizeUser(row) {
  if (!row) return null;
  const { password_hash, ...safe } = row;
  return safe;
}

router.post('/login', async (req, res) => {
  const { 
    email, 
    password, 
    latitude, 
    longitude, 
    deviceInfo, 
    autoPunchIn = false, 
    notes = '' 
  } = req.body || {};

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

  const isFieldStaff = user.role === 'employee' || user.work_type === 'field';
  const hasCoords = isValidCoord(latitude, longitude);

  // STRICT GEOLOCATION ENFORCEMENT:
  // If user is a field employee and GPS coordinates are missing or invalid, BLOCK login!
  if (isFieldStaff && !hasCoords) {
    return res.status(403).json({
      error: 'GPS Location is strictly mandatory for field employees. Login has been blocked. Please enable GPS/Location in your device and allow browser location permissions.',
    });
  }

  // Resolve OpenStreetMap Nominatim street address if coordinates are provided
  let resolvedAddress = null;
  if (hasCoords) {
    try {
      resolvedAddress = await reverseGeocode(latitude, longitude);
    } catch (_) {
      resolvedAddress = `GPS: ${Number(latitude).toFixed(5)}, ${Number(longitude).toFixed(5)}`;
    }
  }

  // Auto-punch in if requested or employee requested check-in on login
  let autoPunchedIn = false;
  const todayStr = formatLocalDate(new Date());

  if (hasCoords && (autoPunchIn || isFieldStaff)) {
    const existing = db
      .prepare('SELECT * FROM attendance_logs WHERE user_id = ? AND work_date = ?')
      .get(user.id, todayStr);

    if (!existing || !existing.check_in_at) {
      const settings = getSettingsMap();
      const now = new Date();
      const nowIso = now.toISOString();
      const status = determineCheckInStatus(now, settings.shift_start, settings.grace_minutes);
      const destination = String(notes || '').trim() || resolvedAddress || 'Field Login Checkpoint';

      try {
        db.transaction(() => {
          const result = db.prepare(`
            INSERT INTO attendance_logs (
              user_id, work_date, work_mode, planned_destination,
              check_in_at, check_in_lat, check_in_lng, check_in_address,
              status
            ) VALUES (?, ?, 'field', ?, ?, ?, ?, ?, ?)
          `).run(
            user.id,
            todayStr,
            destination,
            nowIso,
            Number(latitude),
            Number(longitude),
            resolvedAddress,
            status
          );

          db.prepare(`
            INSERT INTO field_locations (
              user_id, attendance_id, work_date, visit_type,
              destination_name, purpose, latitude, longitude, recorded_at
            ) VALUES (?, ?, ?, 'shift_start', ?, ?, ?, ?, ?)
          `).run(
            user.id,
            result.lastInsertRowid,
            todayStr,
            destination,
            notes || 'Logged in and started field shift',
            Number(latitude),
            Number(longitude),
            nowIso
          );
        })();
        autoPunchedIn = true;
      } catch (err) {
        console.error('Failed to auto-punch in during login:', err.message);
      }
    }
  }

  const token = signToken(user);
  res.json({
    token,
    user: sanitizeUser(user),
    settings: getSettingsMap(),
    gps: hasCoords ? {
      latitude: Number(latitude),
      longitude: Number(longitude),
      address: resolvedAddress,
      autoPunchedIn
    } : null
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
