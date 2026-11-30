import express from 'express';
import { db, getSettingsMap } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { determineCheckInStatus, formatLocalDate } from '../utils/date.js';
import { isValidCoord, reverseGeocode } from '../utils/geo.js';

const router = express.Router();

router.get('/live', authenticate, requireRole('admin'), (req, res) => {
  const workDate = req.query.date || formatLocalDate(new Date());
  const settings = getSettingsMap();

  const staffRows = db
    .prepare(`
      SELECT
        u.id AS user_id,
        u.employee_code,
        u.name,
        u.department,
        u.job_title,
        u.work_type,
        u.phone,
        a.id AS attendance_id,
        a.work_mode,
        a.planned_destination,
        a.customer_name,
        a.customer_phone,
        a.customer_address,
        a.check_in_at,
        a.check_in_lat,
        a.check_in_lng,
        a.check_in_address,
        a.within_office_geofence,
        a.distance_from_office_m,
        a.check_out_at,
        a.check_out_lat,
        a.check_out_lng,
        a.check_out_address,
        a.work_out_note,
        a.status,
        a.work_minutes
      FROM users u
      LEFT JOIN attendance_logs a ON a.user_id = u.id AND a.work_date = ?
      WHERE u.status = 'active'
      ORDER BY
        CASE
          WHEN a.check_in_at IS NOT NULL AND a.check_out_at IS NULL AND a.work_mode = 'field' THEN 0
          WHEN a.check_in_at IS NOT NULL AND a.check_out_at IS NULL THEN 1
          WHEN a.check_out_at IS NOT NULL THEN 2
          ELSE 3
        END,
        u.name ASC
    `)
    .all(workDate);

  const trailStmt = db.prepare(`
    SELECT * FROM field_locations
    WHERE user_id = ? AND work_date = ?
    ORDER BY recorded_at ASC, id ASC
  `);

  const staff = staffRows.map((row) => {
    const trail = trailStmt.all(row.user_id, workDate);
    const latestStop = trail.length > 0 ? trail[trail.length - 1] : null;

    const currentLat = latestStop?.latitude ?? row.check_out_lat ?? row.check_in_lat ?? null;
    const currentLng = latestStop?.longitude ?? row.check_out_lng ?? row.check_in_lng ?? null;
    const currentPlace =
      latestStop?.destination_name ??
      row.check_out_address ??
      row.planned_destination ??
      row.check_in_address ??
      null;

    const currentCustomerName = latestStop?.customer_name ?? row.customer_name ?? null;
    const currentCustomerPhone = latestStop?.customer_phone ?? row.customer_phone ?? null;
    const currentCustomerAddress = latestStop?.customer_address ?? row.customer_address ?? null;

    let dutyState = 'not_started';
    if (row.check_in_at && !row.check_out_at) {
      dutyState = row.work_mode === 'field' ? 'in_field' : 'in_office';
    } else if (row.check_out_at) {
      dutyState = 'completed';
    }

    return {
      ...row,
      dutyState,
      currentLat,
      currentLng,
      currentPlace,
      currentCustomerName,
      currentCustomerPhone,
      currentCustomerAddress,
      latestStop,
      trail,
    };
  });

  const summary = {
    totalActive: staff.length,
    inField: staff.filter((s) => s.dutyState === 'in_field').length,
    inOffice: staff.filter((s) => s.dutyState === 'in_office').length,
    completed: staff.filter((s) => s.dutyState === 'completed').length,
    notStarted: staff.filter((s) => s.dutyState === 'not_started').length,
  };

  res.json({
    workDate,
    summary,
    office: {
      name: settings.office_name,
      lat: Number(settings.office_lat),
      lng: Number(settings.office_lng),
      radiusMeters: Number(settings.office_radius_m || 500),
    },
    staff,
  });
});

router.post('/visit', authenticate, async (req, res) => {
  try {
    const {
      visitType = 'heading_to',
      destinationName,
      customerName,
      customerPhone,
      customerAddress,
      purpose,
      latitude,
      longitude,
      accuracyM,
      photo,
    } = req.body || {};
    const cleanPhoto = typeof photo === 'string' && photo.startsWith('data:image/') ? photo : null;

    const allowed = ['heading_to', 'arrived', 'completed', 'checkpoint'];
    if (!allowed.includes(visitType)) {
      return res.status(400).json({ error: 'Invalid visit checkpoint type' });
    }

    const todayStr = formatLocalDate(new Date());
    let att = db
      .prepare('SELECT * FROM attendance_logs WHERE user_id = ? AND work_date = ?')
      .get(req.user.id, todayStr);

    // If no attendance record found for today (e.g. serverless container restart or auto-punched session),
    // auto-create or restore attendance record so field visit / Clock Out of Office is NEVER blocked!
    if (!att || !att.check_in_at) {
      try {
        const nowIso = new Date().toISOString();
        const settings = getSettingsMap();
        const status = determineCheckInStatus(new Date(), settings.shift_start, settings.grace_minutes);
        if (!att) {
          const insertRes = db.prepare(`
            INSERT INTO attendance_logs (
              user_id, work_date, work_mode, planned_destination,
              check_in_at, check_in_lat, check_in_lng, check_in_address,
              status
            ) VALUES (?, ?, 'field', ?, ?, ?, ?, ?, ?)
          `).run(
            req.user.id,
            todayStr,
            destinationName || 'Field Location',
            nowIso,
            Number(latitude) || 28.618,
            Number(longitude) || 77.378,
            customerAddress || 'Field Site',
            status
          );
          att = db.prepare('SELECT * FROM attendance_logs WHERE id = ?').get(insertRes.lastInsertRowid);
        } else {
          db.prepare(`
            UPDATE attendance_logs
            SET work_mode = 'field',
                planned_destination = COALESCE(planned_destination, ?),
                check_in_at = ?,
                check_in_lat = COALESCE(check_in_lat, ?),
                check_in_lng = COALESCE(check_in_lng, ?),
                check_in_address = COALESCE(check_in_address, ?),
                status = ?
            WHERE id = ?
          `).run(
            destinationName || 'Field Location',
            nowIso,
            Number(latitude) || 28.618,
            Number(longitude) || 77.378,
            customerAddress || 'Field Site',
            status,
            att.id
          );
          att = db.prepare('SELECT * FROM attendance_logs WHERE id = ?').get(att.id);
        }
      } catch (err) {
        console.error('Auto-restore attendance failed:', err.message);
        att = db
          .prepare('SELECT * FROM attendance_logs WHERE user_id = ? AND work_date = ?')
          .get(req.user.id, todayStr);
      }
    }

    if (!att || !att.id) {
      return res.status(400).json({ error: 'Please clock in to start your shift first.' });
    }

    // If attendance log had check_out_at, clear check_out_at so the user can continue their tasks seamlessly
    if (att.check_out_at) {
      try {
        db.prepare('UPDATE attendance_logs SET check_out_at = null, work_out_note = null WHERE id = ?').run(att.id);
        att.check_out_at = null;
      } catch (_) {}
    }

    let dest = String(destinationName || '').trim();
    let cleanName = String(customerName || '').trim();
    let cleanPhone = String(customerPhone || '').trim();
    let cleanAddress = String(customerAddress || '').trim();

    // If any fields are empty (e.g. Clock Out of Office or quick update), fallback to latest stop or attendance log details
    if (!dest || !cleanName || !cleanPhone || !cleanAddress) {
      const lastStop = att.id
        ? db.prepare(`SELECT * FROM field_locations WHERE attendance_id = ? ORDER BY id DESC LIMIT 1`).get(att.id)
        : null;

      if (!dest) dest = lastStop?.destination_name || att?.planned_destination || 'Office / Site';
      if (!cleanName) cleanName = lastStop?.customer_name || att?.customer_name || req.user.name || 'Site Contact';
      if (!cleanPhone) cleanPhone = lastStop?.customer_phone || att?.customer_phone || req.user.phone || '—';
      if (!cleanAddress) cleanAddress = lastStop?.customer_address || att?.customer_address || att?.check_in_address || dest;
    }

    if (!dest) dest = 'Current Site / Office';
    if (!cleanName) cleanName = req.user.name || 'Site Contact';
    if (!cleanPhone) cleanPhone = req.user.phone || '—';
    if (!cleanAddress) cleanAddress = dest;

    // Auto reverse-geocode if coordinates are provided and address is missing or generic
    if (isValidCoord(latitude, longitude) && (!cleanAddress || cleanAddress === 'Office / Site')) {
      try {
        const geoAddr = await reverseGeocode(latitude, longitude);
        if (geoAddr) {
          cleanAddress = geoAddr;
          if (!dest || dest === 'Office / Site') dest = geoAddr.split(',')[0];
        }
      } catch (_) {}
    }

    if (!dest || !cleanName || !cleanPhone || !cleanAddress) {
      return res.status(400).json({
        error: 'Person name, contact number, address, and customer location are required',
      });
    }

    if (!isValidCoord(latitude, longitude)) {
      return res.status(400).json({ error: 'Valid GPS coordinates (latitude and longitude) are required' });
    }

    const nowIso = new Date().toISOString();

    const saveVisit = db.transaction(() => {
      const resInsert = db
        .prepare(`
          INSERT INTO field_locations (
            user_id, attendance_id, work_date, visit_type,
            destination_name, customer_name, customer_phone, customer_address,
            purpose, latitude, longitude, accuracy_m, photo_url, recorded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          req.user.id,
          att.id,
          todayStr,
          visitType,
          dest,
          cleanName,
          cleanPhone,
          cleanAddress,
          purpose ? String(purpose).trim() : (visitType === 'completed' ? 'Task completed at this location' : null),
          Number(latitude),
          Number(longitude),
          accuracyM ? Math.round(Number(accuracyM)) : null,
          cleanPhoto,
          nowIso
        );

      db.prepare(`
        UPDATE attendance_logs
        SET work_mode = 'field',
            planned_destination = ?,
            customer_name = ?,
            customer_phone = ?,
            customer_address = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(dest, cleanName, cleanPhone, cleanAddress, att.id);

      return resInsert.lastInsertRowid;
    });

    const stopId = saveVisit();
    const stop = db.prepare('SELECT * FROM field_locations WHERE id = ?').get(stopId);
    res.status(201).json({ stop });
  } catch (err) {
    console.error('Error in POST /locations/visit:', err);
    res.status(500).json({ error: err.message || 'Failed to record office visit / clock out' });
  }
});

router.get('/trail', authenticate, (req, res) => {
  const workDate = req.query.date || formatLocalDate(new Date());
  let targetUserId = req.user.id;

  if (req.query.userId && req.user.role === 'admin') {
    const requested = db
      .prepare('SELECT id FROM users WHERE id = ?')
      .get(Number(req.query.userId));
    if (!requested) {
      return res.status(404).json({ error: 'Staff member not found' });
    }
    targetUserId = requested.id;
  }

  const stops = db
    .prepare(`
      SELECT * FROM field_locations
      WHERE user_id = ? AND work_date = ?
      ORDER BY recorded_at ASC, id ASC
    `)
    .all(targetUserId, workDate);

  res.json({ workDate, userId: targetUserId, stops });
});

export default router;
