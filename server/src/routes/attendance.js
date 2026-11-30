import express from 'express';
import { db, getSettingsMap } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import {
  addDays,
  calculateWorkMinutes,
  determineCheckInStatus,
  formatLocalDate,
} from '../utils/date.js';
import { haversineMeters, isValidCoord, reverseGeocode, calculateRouteDistanceKm } from '../utils/geo.js';

const router = express.Router();

router.get('/today', authenticate, (req, res) => {
  const todayStr = formatLocalDate(new Date());
  const log = db
    .prepare('SELECT * FROM attendance_logs WHERE user_id = ? AND work_date = ?')
    .get(req.user.id, todayStr);

  const stops = log
    ? db
        .prepare('SELECT * FROM field_locations WHERE attendance_id = ? ORDER BY recorded_at ASC, id ASC')
        .all(log.id)
    : [];

  res.json({
    workDate: todayStr,
    log: log || null,
    stops,
    settings: getSettingsMap(),
  });
});

router.get('/reverse-geocode', authenticate, async (req, res) => {
  const { lat, lng } = req.query;
  const address = await reverseGeocode(lat, lng);
  res.json({ address });
});

router.post('/check-in', authenticate, async (req, res) => {
  const {
    workMode = req.user.work_type === 'field' ? 'field' : 'office',
    plannedDestination,
    customerName,
    customerPhone,
    customerAddress,
    latitude,
    longitude,
    address,
    photo,
  } = req.body || {};
  const cleanPhoto = typeof photo === 'string' && photo.startsWith('data:image/') ? photo : null;

  if (!['office', 'field'].includes(workMode)) {
    return res.status(400).json({ error: 'Work mode must be office or field' });
  }

  const isFieldDuty = workMode === 'field' || req.user.work_type === 'field';
  const hasCoords = isValidCoord(latitude, longitude);

  // STRICT GEOLOCATION: Mandatory for field duty
  if (isFieldDuty && !hasCoords) {
    return res.status(400).json({
      error: 'Live GPS location is strictly mandatory to check in for field duty. Please turn ON device GPS and grant browser permissions.',
    });
  }

  const cleanCustomerName = workMode === 'field' && customerName ? String(customerName).trim() : null;
  const cleanCustomerPhone = workMode === 'field' && customerPhone ? String(customerPhone).trim() : null;
  const cleanCustomerAddress = workMode === 'field' && customerAddress ? String(customerAddress).trim() : null;

  const todayStr = formatLocalDate(new Date());
  const existing = db
    .prepare('SELECT * FROM attendance_logs WHERE user_id = ? AND work_date = ?')
    .get(req.user.id, todayStr);

  if (existing && existing.check_in_at) {
    return res.status(409).json({ error: 'You have already started your shift today' });
  }

  const settings = getSettingsMap();
  const now = new Date();
  const nowIso = now.toISOString();
  const status = determineCheckInStatus(now, settings.shift_start, settings.grace_minutes);

  const latNum = hasCoords ? Number(latitude) : null;
  const lngNum = hasCoords ? Number(longitude) : null;

  let withinGeofence = null;
  let distanceMeters = null;

  if (workMode === 'office' && hasCoords) {
    const officeLat = Number(settings.office_lat);
    const officeLng = Number(settings.office_lng);
    const radius = Number(settings.office_radius_m || 500);
    if (isValidCoord(officeLat, officeLng)) {
      distanceMeters = haversineMeters(latNum, lngNum, officeLat, officeLng);
      withinGeofence = distanceMeters <= radius ? 1 : 0;
    }
  }

  // Automatic Reverse Geocoding with OpenStreetMap Nominatim
  let resolvedAddress = cleanCustomerAddress || String(address || '').trim();
  if (!resolvedAddress && hasCoords) {
    try {
      resolvedAddress = await reverseGeocode(latNum, lngNum);
    } catch (_) {
      resolvedAddress = `GPS: ${latNum.toFixed(5)}, ${lngNum.toFixed(5)}`;
    }
  }

  if (!resolvedAddress) {
    resolvedAddress =
      workMode === 'office'
        ? settings.office_name || 'Main Office'
        : String(plannedDestination || 'Field Assignment').trim();
  }

  const resolvedDestination =
    workMode === 'field'
      ? String(plannedDestination || resolvedAddress).trim()
      : String(plannedDestination || '').trim() || settings.office_name || 'Main Office';

  const insertShift = db.transaction(() => {
    const result = db
      .prepare(`
        INSERT INTO attendance_logs (
          user_id, work_date, work_mode, planned_destination,
          customer_name, customer_phone, customer_address,
          check_in_at, check_in_lat, check_in_lng, check_in_address,
          within_office_geofence, distance_from_office_m, status, check_in_photo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        req.user.id,
        todayStr,
        workMode,
        resolvedDestination,
        cleanCustomerName,
        cleanCustomerPhone,
        cleanCustomerAddress,
        nowIso,
        latNum,
        lngNum,
        resolvedAddress,
        withinGeofence,
        distanceMeters,
        status,
        cleanPhoto
      );

    if (workMode === 'field' && hasCoords) {
      db.prepare(`
        INSERT INTO field_locations (
          user_id, attendance_id, work_date, visit_type,
          destination_name, customer_name, customer_phone, customer_address,
          purpose, latitude, longitude, photo_url, recorded_at
        ) VALUES (?, ?, ?, 'shift_start', ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        req.user.id,
        result.lastInsertRowid,
        todayStr,
        resolvedDestination,
        cleanCustomerName,
        cleanCustomerPhone,
        cleanCustomerAddress,
        'Started field shift',
        latNum,
        lngNum,
        cleanPhoto,
        nowIso
      );
    }

    return result.lastInsertRowid;
  });

  const attId = insertShift();
  const created = db.prepare('SELECT * FROM attendance_logs WHERE id = ?').get(attId);
  const stops = db
    .prepare('SELECT * FROM field_locations WHERE attendance_id = ? ORDER BY recorded_at ASC')
    .all(attId);

  res.status(201).json({ log: created, stops });
});

router.post('/check-out', authenticate, async (req, res) => {
  const { latitude, longitude, address, workOutNote, photo } = req.body || {};
  const cleanPhoto = typeof photo === 'string' && photo.startsWith('data:image/') ? photo : null;
  const todayStr = formatLocalDate(new Date());

  const existing = db
    .prepare('SELECT * FROM attendance_logs WHERE user_id = ? AND work_date = ?')
    .get(req.user.id, todayStr);

  if (!existing || !existing.check_in_at) {
    return res.status(400).json({ error: 'You have not started your shift today' });
  }

  if (existing.check_out_at) {
    return res.status(409).json({ error: 'You have already clocked out for today' });
  }

  const isFieldDuty = existing.work_mode === 'field' || req.user.work_type === 'field';
  const hasCoords = isValidCoord(latitude, longitude);

  // STRICT GEOLOCATION: Mandatory for field duty clock-out
  if (isFieldDuty && !hasCoords) {
    return res.status(400).json({
      error: 'Live GPS location is strictly mandatory to clock out from field duty. Please turn ON location.',
    });
  }

  const nowIso = new Date().toISOString();
  const workMinutes = calculateWorkMinutes(existing.check_in_at, nowIso);
  const latNum = hasCoords ? Number(latitude) : null;
  const lngNum = hasCoords ? Number(longitude) : null;
  // Reverse geocode punch-out location
  let resolvedAddress =
    String(address || '').trim() ||
    existing.customer_address;

  if (!resolvedAddress && hasCoords) {
    try {
      resolvedAddress = await reverseGeocode(latNum, lngNum);
    } catch (_) {
      resolvedAddress = `GPS: ${latNum.toFixed(5)}, ${lngNum.toFixed(5)}`;
    }
  }

  if (!resolvedAddress) {
    resolvedAddress = existing.planned_destination || existing.check_in_address || 'Field Shift End';
  }

  const endShift = db.transaction(() => {
    db.prepare(`
      UPDATE attendance_logs
      SET check_out_at = ?, check_out_lat = ?, check_out_lng = ?,
          check_out_address = ?, work_out_note = ?, work_minutes = ?,
          check_out_photo = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      nowIso,
      latNum,
      lngNum,
      resolvedAddress,
      workOutNote ? String(workOutNote).trim() : null,
      workMinutes,
      cleanPhoto,
      existing.id
    );

    if (existing.work_mode === 'field' && hasCoords) {
      db.prepare(`
        INSERT INTO field_locations (
          user_id, attendance_id, work_date, visit_type,
          destination_name, customer_name, customer_phone, customer_address,
          purpose, latitude, longitude, photo_url, recorded_at
        ) VALUES (?, ?, ?, 'shift_end', ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        req.user.id,
        existing.id,
        todayStr,
        existing.planned_destination || resolvedAddress || 'Field Shift End',
        existing.customer_name,
        existing.customer_phone,
        existing.customer_address,
        workOutNote ? String(workOutNote).trim() : 'Work completed and clocked out',
        latNum,
        lngNum,
        cleanPhoto,
        nowIso
      );
    }
  });

  endShift();
  const updated = db.prepare('SELECT * FROM attendance_logs WHERE id = ?').get(existing.id);
  const stops = db
    .prepare('SELECT * FROM field_locations WHERE attendance_id = ? ORDER BY recorded_at ASC')
    .all(existing.id);

  res.json({ log: updated, stops });
});

function buildLogFilters(req) {
  const todayStr = formatLocalDate(new Date());
  const {
    startDate = addDays(todayStr, -29),
    endDate = todayStr,
    workMode = 'all',
    status = 'all',
    department = 'all',
    userId = 'all',
    search = '',
  } = req.query;

  const where = ['a.work_date >= ?', 'a.work_date <= ?'];
  const params = [startDate, endDate];

  if (req.user.role === 'employee') {
    where.push('a.user_id = ?');
    params.push(req.user.id);
  } else if (userId && userId !== 'all') {
    where.push('a.user_id = ?');
    params.push(Number(userId));
  } else if (req.user.role === 'manager') {
    where.push('u.department = ?');
    params.push(req.user.department);
  } else if (department && department !== 'all') {
    where.push('u.department = ?');
    params.push(department);
  }

  if (workMode && workMode !== 'all') {
    where.push('a.work_mode = ?');
    params.push(workMode);
  }

  if (status && status !== 'all') {
    where.push('a.status = ?');
    params.push(status);
  }

  if (search && String(search).trim()) {
    const term = `%${String(search).trim().toLowerCase()}%`;
    where.push(
      '(lower(u.name) LIKE ? OR lower(u.employee_code) LIKE ? OR lower(COALESCE(a.planned_destination, "")) LIKE ? OR lower(COALESCE(a.customer_name, "")) LIKE ? OR lower(COALESCE(a.customer_phone, "")) LIKE ?)'
    );
    params.push(term, term, term, term, term);
  }

  return { startDate, endDate, where, params };
}

router.get('/', authenticate, (req, res) => {
  const { where, params } = buildLogFilters(req);

  const logs = db
    .prepare(`
      SELECT
        a.*,
        u.name AS user_name,
        u.employee_code,
        u.department,
        u.job_title,
        u.work_type,
        (SELECT COUNT(*) FROM field_locations fl WHERE fl.attendance_id = a.id) AS stops_count
      FROM attendance_logs a
      JOIN users u ON u.id = a.user_id
      WHERE ${where.join(' AND ')}
      ORDER BY a.work_date DESC, COALESCE(a.check_in_at, a.created_at) DESC
      LIMIT 500
    `)
    .all(...params);

  // Compute total travel distance (KM) for each attendance log
  const attIds = logs.map((l) => l.id).filter(Boolean);
  let stopsByAtt = {};
  if (attIds.length > 0) {
    try {
      const placeholders = attIds.map(() => '?').join(',');
      const allStops = db
        .prepare(`
          SELECT attendance_id, latitude, longitude, destination_name, recorded_at, visit_type
          FROM field_locations
          WHERE attendance_id IN (${placeholders})
          ORDER BY recorded_at ASC
        `)
        .all(...attIds);

      for (const s of allStops) {
        if (!stopsByAtt[s.attendance_id]) stopsByAtt[s.attendance_id] = [];
        stopsByAtt[s.attendance_id].push(s);
      }
    } catch (_) {}
  }

  const fuelRate = Number(getSettingsMap().fuel_rate_per_km || 6);
  const enrichedLogs = logs.map((l) => {
    const s = stopsByAtt[l.id] || [];
    const distKm = calculateRouteDistanceKm(l.check_in_lat, l.check_in_lng, s, l.check_out_lat, l.check_out_lng);
    return {
      ...l,
      distance_km: distKm,
      travel_allowance: Math.round(distKm * fuelRate),
      fuel_rate_per_km: fuelRate,
    };
  });

  res.json({ logs: enrichedLogs });
});

router.get('/:id/detail', authenticate, (req, res) => {
  const log = db
    .prepare(`
      SELECT
        a.*,
        u.name AS user_name,
        u.employee_code,
        u.phone,
        u.department,
        u.job_title
      FROM attendance_logs a
      JOIN users u ON u.id = a.user_id
      WHERE a.id = ?
    `)
    .get(req.params.id);

  if (!log) {
    return res.status(404).json({ error: 'Record not found' });
  }

  // Security check: employees can only view their own records
  if (req.user.role === 'employee' && log.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const stops = db
    .prepare('SELECT * FROM field_locations WHERE attendance_id = ? ORDER BY recorded_at ASC, id ASC')
    .all(log.id);

  const totalDistanceKm = calculateRouteDistanceKm(
    log.check_in_lat,
    log.check_in_lng,
    stops,
    log.check_out_lat,
    log.check_out_lng
  );

  const settings = getSettingsMap();
  const hqLat = Number(settings.office_lat);
  const hqLng = Number(settings.office_lng);
  const hasHq = isValidCoord(hqLat, hqLng);
  const calcHqKm = (lat, lng) =>
    hasHq && isValidCoord(lat, lng)
      ? Number((haversineMeters(hqLat, hqLng, Number(lat), Number(lng)) / 1000).toFixed(1))
      : null;

  // Generate clear step-by-step day journey timeline
  const timeline = [];
  if (log.check_in_at) {
    timeline.push({
      time: log.check_in_at,
      title: 'Shift Started & Clocked In',
      subtitle: log.planned_destination || log.check_in_address || 'Office 1 Assignment',
      address: log.check_in_address || 'Office / Starting Point',
      lat: log.check_in_lat,
      lng: log.check_in_lng,
      hopKm: 0,
      fromHqKm: calcHqKm(log.check_in_lat, log.check_in_lng),
      photoUrl: log.check_in_photo || null,
      type: 'check_in',
    });
  }

  let prevCoord = log.check_in_lat && log.check_in_lng ? { lat: log.check_in_lat, lng: log.check_in_lng } : null;

  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    let type = 'office_work';
    let title = `Office Stop: ${s.destination_name}`;
    if (s.visit_type === 'completed') {
      type = 'completed';
      title = `Office Work Ended / Clocked Out: ${s.destination_name}`;
    } else if (s.visit_type === 'shift_start') {
      type = 'check_in';
      title = `Started Office Work: ${s.destination_name}`;
    } else if (s.visit_type === 'heading_to') {
      type = 'travel';
      title = `Heading to Next Office: ${s.destination_name}`;
    }

    let hopKm = 0;
    if (prevCoord && isValidCoord(s.latitude, s.longitude)) {
      hopKm = Number((haversineMeters(prevCoord.lat, prevCoord.lng, Number(s.latitude), Number(s.longitude)) / 1000).toFixed(1));
    }
    if (isValidCoord(s.latitude, s.longitude)) {
      prevCoord = { lat: Number(s.latitude), lng: Number(s.longitude) };
    }

    timeline.push({
      time: s.recorded_at,
      title,
      subtitle: s.customer_name ? `Contact: ${s.customer_name} ${s.customer_phone ? '(' + s.customer_phone + ')' : ''}` : (s.purpose || 'Work checkpoint'),
      address: s.customer_address || s.destination_name,
      purpose: s.purpose,
      lat: s.latitude,
      lng: s.longitude,
      hopKm,
      fromHqKm: calcHqKm(s.latitude, s.longitude),
      photoUrl: s.photo_url || null,
      type,
    });
  }

  if (log.check_out_at) {
    let finalHopKm = 0;
    if (prevCoord && isValidCoord(log.check_out_lat, log.check_out_lng)) {
      finalHopKm = Number((haversineMeters(prevCoord.lat, prevCoord.lng, Number(log.check_out_lat), Number(log.check_out_lng)) / 1000).toFixed(1));
    }
    timeline.push({
      time: log.check_out_at,
      title: 'Shift Completed & Final Clock Out',
      subtitle: log.work_out_note ? `Notes: ${log.work_out_note}` : 'All office tasks finished',
      address: log.check_out_address || log.check_in_address,
      lat: log.check_out_lat,
      lng: log.check_out_lng,
      hopKm: finalHopKm,
      fromHqKm: calcHqKm(log.check_out_lat, log.check_out_lng),
      photoUrl: log.check_out_photo || null,
      type: 'check_out',
    });
  }

  // Attach duration spent between consecutive timeline events
  for (let i = 0; i < timeline.length; i++) {
    const currTime = timeline[i].time ? new Date(timeline[i].time).getTime() : null;
    if (i < timeline.length - 1 && currTime) {
      const nextTime = timeline[i + 1].time ? new Date(timeline[i + 1].time).getTime() : null;
      if (nextTime && nextTime >= currTime) {
        timeline[i].durationMinutes = Math.round((nextTime - currTime) / 60000);
        timeline[i].untilTime = timeline[i + 1].time;
      }
    } else if (i === timeline.length - 1 && currTime && !log.check_out_at && timeline[i].type !== 'check_out') {
      const nowMs = Date.now();
      if (nowMs >= currTime) {
        timeline[i].durationMinutes = Math.round((nowMs - currTime) / 60000);
        timeline[i].isOngoing = true;
      }
    }
  }

  // Build per-office work summary (how much time spent & distance for each office)
  const officeSessions = [];
  if (log.check_in_at) {
    const startStops = stops.filter((s) => ['shift_start', 'heading_to', 'arrived'].includes(s.visit_type));
    const endStops = stops.filter((s) => s.visit_type === 'completed');

    if (startStops.length === 0) {
      // Single office / HQ shift
      const endTs = log.check_out_at || null;
      const mins = endTs
        ? Math.max(0, Math.round((new Date(endTs) - new Date(log.check_in_at)) / 60000))
        : Math.max(0, Math.round((Date.now() - new Date(log.check_in_at)) / 60000));
      officeSessions.push({
        officeNumber: 1,
        name: log.planned_destination || log.check_in_address || 'Office 1',
        address: log.check_in_address || 'Main Office',
        startTime: log.check_in_at,
        endTime: endTs,
        durationMinutes: log.work_minutes || mins,
        travelKm: totalDistanceKm,
        fromHqKm: calcHqKm(log.check_in_lat, log.check_in_lng),
        status: endTs ? 'completed' : 'active',
      });
    } else {
      let lastPt = isValidCoord(log.check_in_lat, log.check_in_lng)
        ? { lat: Number(log.check_in_lat), lng: Number(log.check_in_lng) }
        : null;
      for (let i = 0; i < startStops.length; i++) {
        const st = startStops[i];
        const nextStart = startStops[i + 1];
        const matchingEnd =
          endStops.find(
            (e) =>
              new Date(e.recorded_at) >= new Date(st.recorded_at) &&
              (!nextStart || new Date(e.recorded_at) <= new Date(nextStart.recorded_at))
          ) ||
          (nextStart ? { recorded_at: nextStart.recorded_at } : null) ||
          (i === startStops.length - 1 && log.check_out_at ? { recorded_at: log.check_out_at } : null);

        const endTs = matchingEnd ? matchingEnd.recorded_at : null;
        const mins = endTs
          ? Math.max(0, Math.round((new Date(endTs) - new Date(st.recorded_at)) / 60000))
          : Math.max(0, Math.round((Date.now() - new Date(st.recorded_at)) / 60000));

        let travelKm = 0;
        if (lastPt && isValidCoord(st.latitude, st.longitude)) {
          travelKm = Number(
            (haversineMeters(lastPt.lat, lastPt.lng, Number(st.latitude), Number(st.longitude)) / 1000).toFixed(1)
          );
        }
        if (isValidCoord(st.latitude, st.longitude)) {
          lastPt = { lat: Number(st.latitude), lng: Number(st.longitude) };
        }

        officeSessions.push({
          officeNumber: i + 1,
          name: st.destination_name || `Office ${i + 1}`,
          address: st.customer_address || st.destination_name,
          startTime: st.recorded_at,
          endTime: endTs,
          durationMinutes: mins,
          travelKm,
          fromHqKm: calcHqKm(st.latitude, st.longitude),
          status: endTs ? 'completed' : 'active',
        });
      }
    }
  }

  const fuelRatePerKm = Number(settings.fuel_rate_per_km || 6);
  const travelAllowance = Math.round(totalDistanceKm * fuelRatePerKm);

  res.json({
    log: {
      ...log,
      distance_km: totalDistanceKm,
      travel_allowance: travelAllowance,
      fuel_rate_per_km: fuelRatePerKm,
    },
    stops,
    totalDistanceKm,
    travelAllowance,
    fuelRatePerKm,
    timeline,
    officeSessions,
  });
});

function escapeCsv(val) {
  const s = val === null || val === undefined ? '' : String(val);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

router.get('/export.csv', authenticate, (req, res) => {
  const { startDate, endDate, where, params } = buildLogFilters(req);

  const rows = db
    .prepare(`
      SELECT
        a.work_date, u.employee_code, u.name, u.department, a.work_mode,
        a.status, a.planned_destination, a.customer_name, a.customer_phone,
        a.customer_address, a.check_in_at, a.check_in_address,
        a.within_office_geofence, a.check_out_at, a.check_out_address,
        a.work_minutes, a.work_out_note,
        (SELECT COUNT(*) FROM field_locations fl WHERE fl.attendance_id = a.id) AS stops_count
      FROM attendance_logs a
      JOIN users u ON u.id = a.user_id
      WHERE ${where.join(' AND ')}
      ORDER BY a.work_date DESC, u.employee_code ASC
    `)
    .all(...params);

  const fmtTime = (iso) =>
    iso
      ? new Date(iso).toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
      : '';

  const header = [
    'Date',
    'Code',
    'Employee Name',
    'Department',
    'Work Mode',
    'Status',
    'Customer Location (Where to go)',
    'Contact Person Name',
    'Contact Number',
    'Visit Address',
    'Clock In Time',
    'Clock In Location',
    'Office Geofence',
    'Clock Out Time',
    'Clock Out Location',
    'Field Stops',
    'Hours Worked',
    'End of Shift Note',
  ];

  const lines = [header.map(escapeCsv).join(',')];
  for (const r of rows) {
    const geofence =
      r.work_mode === 'field'
        ? 'Field'
        : r.within_office_geofence === 1
        ? 'Inside HQ'
        : r.within_office_geofence === 0
        ? 'Outside HQ'
        : 'N/A';

    lines.push(
      [
        r.work_date,
        r.employee_code,
        r.name,
        r.department,
        r.work_mode,
        r.status,
        r.planned_destination || '',
        r.customer_name || '',
        r.customer_phone || '',
        r.customer_address || '',
        fmtTime(r.check_in_at),
        r.check_in_address || '',
        geofence,
        fmtTime(r.check_out_at),
        r.check_out_address || '',
        r.stops_count || 0,
        r.work_minutes ? (r.work_minutes / 60).toFixed(2) : '0.00',
        r.work_out_note || '',
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="trackdesk-attendance-${startDate}-to-${endDate}.csv"`
  );
  res.send(`\uFEFF${lines.join('\r\n')}`);
});

export default router;
