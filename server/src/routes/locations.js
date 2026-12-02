import express from 'express';
import { cols, getNextId, getSettingsMap } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { determineCheckInStatus, formatLocalDate } from '../utils/date.js';
import { isValidCoord, reverseGeocode, calculateShortestPathRouteKm } from '../utils/geo.js';

const router = express.Router();

router.get('/live', authenticate, requireRole('admin'), async (req, res) => {
  const workDate = req.query.date || formatLocalDate(new Date());
  const settings = await getSettingsMap();
  const { users, attendance_logs, field_locations } = cols();

  const activeUsers = await users
    .find({ status: 'active' }, { projection: { _id: 0, password_hash: 0 } })
    .sort({ name: 1 })
    .toArray();

  const todayLogs = await attendance_logs
    .find({ work_date: workDate }, { projection: { _id: 0 } })
    .toArray();
  const logByUser = Object.fromEntries(todayLogs.map((l) => [l.user_id, l]));

  const allTrails = await field_locations
    .find({ work_date: workDate }, { projection: { _id: 0 } })
    .sort({ recorded_at: 1, id: 1 })
    .toArray();
  const trailsByUser = {};
  for (const t of allTrails) {
    if (!trailsByUser[t.user_id]) trailsByUser[t.user_id] = [];
    trailsByUser[t.user_id].push(t);
  }

  const staff = activeUsers.map((u) => {
    const a = logByUser[u.id] || {};
    const trail = trailsByUser[u.id] || [];
    const latestStop = trail.length > 0 ? trail[trail.length - 1] : null;

    const currentLat = latestStop?.latitude ?? a.check_out_lat ?? a.check_in_lat ?? null;
    const currentLng = latestStop?.longitude ?? a.check_out_lng ?? a.check_in_lng ?? null;
    const currentPlace =
      latestStop?.destination_name ??
      a.check_out_address ??
      a.planned_destination ??
      a.check_in_address ??
      null;

    const currentCustomerName = latestStop?.customer_name ?? a.customer_name ?? null;
    const currentCustomerPhone = latestStop?.customer_phone ?? a.customer_phone ?? null;
    const currentCustomerAddress = latestStop?.customer_address ?? a.customer_address ?? null;

    let dutyState = 'not_started';
    if (a.check_in_at && !a.check_out_at) {
      dutyState = a.work_mode === 'field' ? 'in_field' : 'in_office';
    } else if (a.check_out_at) {
      dutyState = 'completed';
    }

    return {
      user_id: u.id,
      employee_code: u.employee_code,
      name: u.name,
      department: u.department,
      job_title: u.job_title,
      work_type: u.work_type,
      phone: u.phone,
      attendance_id: a.id ?? null,
      work_mode: a.work_mode ?? null,
      planned_destination: a.planned_destination ?? null,
      customer_name: a.customer_name ?? null,
      customer_phone: a.customer_phone ?? null,
      customer_address: a.customer_address ?? null,
      check_in_at: a.check_in_at ?? null,
      check_in_lat: a.check_in_lat ?? null,
      check_in_lng: a.check_in_lng ?? null,
      check_in_address: a.check_in_address ?? null,
      within_office_geofence: a.within_office_geofence ?? null,
      distance_from_office_m: a.distance_from_office_m ?? null,
      check_out_at: a.check_out_at ?? null,
      check_out_lat: a.check_out_lat ?? null,
      check_out_lng: a.check_out_lng ?? null,
      check_out_address: a.check_out_address ?? null,
      work_out_note: a.work_out_note ?? null,
      status: a.status ?? null,
      work_minutes: a.work_minutes ?? null,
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

  const priority = { in_field: 0, in_office: 1, completed: 2, not_started: 3 };
  staff.sort((x, y) => {
    const px = priority[x.dutyState] ?? 3;
    const py = priority[y.dutyState] ?? 3;
    if (px !== py) return px - py;
    return x.name.localeCompare(y.name);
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
    const { attendance_logs, field_locations } = cols();
    let att = await attendance_logs.findOne({ user_id: req.user.id, work_date: todayStr });

    if (!att || !att.check_in_at) {
      try {
        const nowIso = new Date().toISOString();
        const settings = await getSettingsMap();
        const status = determineCheckInStatus(new Date(), settings.shift_start, settings.grace_minutes);
        if (!att) {
          const attId = await getNextId('attendance_logs');
          const doc = {
            id: attId,
            user_id: req.user.id,
            work_date: todayStr,
            work_mode: 'field',
            planned_destination: destinationName || 'Field Location',
            customer_name: null,
            customer_phone: null,
            customer_address: null,
            check_in_at: nowIso,
            check_in_lat: Number(latitude) || 28.618,
            check_in_lng: Number(longitude) || 77.378,
            check_in_address: customerAddress || 'Field Site',
            within_office_geofence: null,
            distance_from_office_m: null,
            check_out_at: null,
            check_out_lat: null,
            check_out_lng: null,
            check_out_address: null,
            work_out_note: null,
            status,
            work_minutes: 0,
            check_in_photo: null,
            check_out_photo: null,
            created_at: nowIso,
            updated_at: nowIso,
          };
          await attendance_logs.insertOne(doc);
          att = doc;
        } else {
          await attendance_logs.updateOne(
            { id: att.id },
            {
              $set: {
                work_mode: 'field',
                planned_destination: att.planned_destination || destinationName || 'Field Location',
                check_in_at: nowIso,
                check_in_lat: att.check_in_lat ?? (Number(latitude) || 28.618),
                check_in_lng: att.check_in_lng ?? (Number(longitude) || 77.378),
                check_in_address: att.check_in_address || customerAddress || 'Field Site',
                status,
                updated_at: nowIso,
              },
            }
          );
          att = await attendance_logs.findOne({ id: att.id });
        }
      } catch (err) {
        console.error('Auto-restore attendance failed:', err.message);
        att = await attendance_logs.findOne({ user_id: req.user.id, work_date: todayStr });
      }
    }

    if (!att || !att.id) {
      return res.status(400).json({ error: 'Please clock in to start your shift first.' });
    }

    if (att.check_out_at) {
      try {
        await attendance_logs.updateOne(
          { id: att.id },
          { $set: { check_out_at: null, work_out_note: null } }
        );
        att.check_out_at = null;
      } catch (_) {}
    }

    let dest = String(destinationName || '').trim();
    let cleanName = String(customerName || '').trim();
    let cleanPhone = String(customerPhone || '').trim();
    let cleanAddress = String(customerAddress || '').trim();

    if (!dest || !cleanName || !cleanPhone || !cleanAddress) {
      const lastStop = await field_locations
        .find({ attendance_id: att.id })
        .sort({ id: -1 })
        .limit(1)
        .next();

      if (!dest) dest = lastStop?.destination_name || att?.planned_destination || 'Office / Site';
      if (!cleanName) cleanName = lastStop?.customer_name || att?.customer_name || req.user.name || 'Site Contact';
      if (!cleanPhone) cleanPhone = lastStop?.customer_phone || att?.customer_phone || req.user.phone || '—';
      if (!cleanAddress) cleanAddress = lastStop?.customer_address || att?.customer_address || att?.check_in_address || dest;
    }

    if (!dest) dest = 'Current Site / Office';
    if (!cleanName) cleanName = req.user.name || 'Site Contact';
    if (!cleanPhone) cleanPhone = req.user.phone || '—';
    if (!cleanAddress) cleanAddress = dest;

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
    const stopId = await getNextId('field_locations');
    const stopDoc = {
      id: stopId,
      user_id: req.user.id,
      attendance_id: att.id,
      work_date: todayStr,
      visit_type: visitType,
      destination_name: dest,
      customer_name: cleanName,
      customer_phone: cleanPhone,
      customer_address: cleanAddress,
      purpose: purpose ? String(purpose).trim() : (visitType === 'completed' ? 'Task completed at this location' : null),
      latitude: Number(latitude),
      longitude: Number(longitude),
      accuracy_m: accuracyM ? Math.round(Number(accuracyM)) : null,
      photo_url: cleanPhoto,
      recorded_at: nowIso,
    };

    await field_locations.insertOne(stopDoc);

    // Recompute shortest path KM for this shift
    let shortestKm = att.shortest_path_km ?? 0;
    try {
      const settings = await getSettingsMap();
      const hqCoord = isValidCoord(settings.office_lat, settings.office_lng)
        ? { lat: Number(settings.office_lat), lng: Number(settings.office_lng) }
        : null;
      const allStops = await field_locations.find({ attendance_id: att.id }).sort({ recorded_at: 1, id: 1 }).toArray();
      shortestKm = await calculateShortestPathRouteKm(
        att.check_in_lat,
        att.check_in_lng,
        allStops,
        att.check_out_lat,
        att.check_out_lng,
        hqCoord
      );
    } catch (_) {}

    await attendance_logs.updateOne(
      { id: att.id },
      {
        $set: {
          work_mode: 'field',
          planned_destination: dest,
          customer_name: cleanName,
          customer_phone: cleanPhone,
          customer_address: cleanAddress,
          shortest_path_km: shortestKm,
          updated_at: nowIso,
        },
      }
    );

    const { _id, ...stop } = stopDoc;
    res.status(201).json({ stop });
  } catch (err) {
    console.error('Error in POST /locations/visit:', err);
    res.status(500).json({ error: err.message || 'Failed to record office visit / clock out' });
  }
});

router.get('/trail', authenticate, async (req, res) => {
  const workDate = req.query.date || formatLocalDate(new Date());
  let targetUserId = req.user.id;
  const { users, field_locations } = cols();

  if (req.query.userId && req.user.role === 'admin') {
    const requested = await users.findOne({ id: Number(req.query.userId) });
    if (!requested) {
      return res.status(404).json({ error: 'Staff member not found' });
    }
    targetUserId = requested.id;
  }

  const stops = await field_locations
    .find({ user_id: targetUserId, work_date: workDate }, { projection: { _id: 0 } })
    .sort({ recorded_at: 1, id: 1 })
    .toArray();

  res.json({ workDate, userId: targetUserId, stops });
});

export default router;
