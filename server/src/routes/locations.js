import express from 'express';
import { db, getSettingsMap } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { formatLocalDate } from '../utils/date.js';
import { isValidCoord } from '../utils/geo.js';

const router = express.Router();

router.get('/live', authenticate, requireRole('admin', 'manager'), (req, res) => {
  const workDate = req.query.date || formatLocalDate(new Date());
  const settings = getSettingsMap();

  const deptClause = req.user.role === 'manager' ? 'AND u.department = ?' : '';
  const params = req.user.role === 'manager' ? [workDate, req.user.department] : [workDate];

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
      WHERE u.status = 'active' ${deptClause}
      ORDER BY
        CASE
          WHEN a.check_in_at IS NOT NULL AND a.check_out_at IS NULL AND a.work_mode = 'field' THEN 0
          WHEN a.check_in_at IS NOT NULL AND a.check_out_at IS NULL THEN 1
          WHEN a.check_out_at IS NOT NULL THEN 2
          ELSE 3
        END,
        u.name ASC
    `)
    .all(...params);

  const trailStmt = db.prepare(`
    SELECT * FROM field_locations
    WHERE user_id = ? AND work_date = ?
    ORDER BY recorded_at ASC, id ASC
  `);

  const staff = staffRows.map((row) => {
    const trail = trailStmt.all(row.user_id, workDate);
    const latestStop = trail.length > 0 ? trail[trail.length - 1] : null;

    let currentLat = latestStop?.latitude ?? row.check_out_lat ?? row.check_in_lat ?? null;
    let currentLng = latestStop?.longitude ?? row.check_out_lng ?? row.check_in_lng ?? null;
    let currentPlace =
      latestStop?.destination_name ??
      row.check_out_address ??
      row.planned_destination ??
      row.check_in_address ??
      null;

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

router.post('/visit', authenticate, (req, res) => {
  const {
    visitType = 'heading_to',
    destinationName,
    purpose,
    latitude,
    longitude,
    accuracyM,
  } = req.body || {};

  const allowed = ['heading_to', 'arrived', 'completed', 'checkpoint'];
  if (!allowed.includes(visitType)) {
    return res.status(400).json({ error: 'Invalid visit checkpoint type' });
  }

  if (!String(destinationName || '').trim()) {
    return res.status(400).json({ error: 'Destination or site name is required' });
  }

  if (!isValidCoord(latitude, longitude)) {
    return res.status(400).json({ error: 'Valid GPS coordinates (latitude and longitude) are required' });
  }

  const todayStr = formatLocalDate(new Date());
  const att = db
    .prepare('SELECT * FROM attendance_logs WHERE user_id = ? AND work_date = ?')
    .get(req.user.id, todayStr);

  if (!att || !att.check_in_at) {
    return res.status(400).json({ error: 'Please clock in to start your shift before logging field visits' });
  }

  if (att.check_out_at) {
    return res.status(400).json({ error: 'Your shift has already ended for today' });
  }

  const nowIso = new Date().toISOString();
  const dest = String(destinationName).trim();

  const saveVisit = db.transaction(() => {
    const resInsert = db
      .prepare(`
        INSERT INTO field_locations (
          user_id, attendance_id, work_date, visit_type,
          destination_name, purpose, latitude, longitude, accuracy_m, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        req.user.id,
        att.id,
        todayStr,
        visitType,
        dest,
        purpose ? String(purpose).trim() : null,
        Number(latitude),
        Number(longitude),
        accuracyM ? Math.round(Number(accuracyM)) : null,
        nowIso
      );

    db.prepare(`
      UPDATE attendance_logs
      SET work_mode = 'field', planned_destination = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(dest, att.id);

    return resInsert.lastInsertRowid;
  });

  const stopId = saveVisit();
  const stop = db.prepare('SELECT * FROM field_locations WHERE id = ?').get(stopId);
  res.status(201).json({ stop });
});

router.get('/trail', authenticate, (req, res) => {
  const workDate = req.query.date || formatLocalDate(new Date());
  let targetUserId = req.user.id;

  if (req.query.userId && req.user.role !== 'employee') {
    const requested = db.prepare('SELECT id, department FROM users WHERE id = ?').get(Number(req.query.userId));
    if (!requested) {
      return res.status(404).json({ error: 'Staff member not found' });
    }
    if (req.user.role === 'manager' && requested.department !== req.user.department) {
      return res.status(403).json({ error: 'Managers can only view trails within their department' });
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
