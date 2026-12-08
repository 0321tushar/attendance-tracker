import express from 'express';
import { cols, getNextId, getSettingsMap } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import {
  addDays,
  calculateWorkMinutes,
  determineCheckInStatus,
  formatLocalDate,
} from '../utils/date.js';
import {
  haversineMeters,
  isValidCoord,
  reverseGeocode,
  calculateRouteDistanceKm,
  calculateShortestPathRouteKm,
  getShortestRoadKm,
} from '../utils/geo.js';

const router = express.Router();

router.get('/today', authenticate, async (req, res) => {
  const todayStr = formatLocalDate(new Date());
  const { attendance_logs, field_locations } = cols();

  const log = await attendance_logs.findOne(
    { user_id: req.user.id, work_date: todayStr },
    { projection: { _id: 0 } }
  );

  const stops = log
    ? await field_locations
        .find({ attendance_id: log.id }, { projection: { _id: 0 } })
        .sort({ recorded_at: 1, id: 1 })
        .toArray()
    : [];

  res.json({
    workDate: todayStr,
    log: log || null,
    stops,
    settings: await getSettingsMap(),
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

  const hasCoords = isValidCoord(latitude, longitude);

  if (!hasCoords) {
    return res.status(400).json({
      error: 'Live GPS location is strictly mandatory to Punch In. Please turn ON device GPS and allow browser location permissions.',
    });
  }

  const cleanCustomerName = workMode === 'field' && customerName ? String(customerName).trim() : null;
  const cleanCustomerPhone = workMode === 'field' && customerPhone ? String(customerPhone).trim() : null;
  const cleanCustomerAddress = workMode === 'field' && customerAddress ? String(customerAddress).trim() : null;

  const todayStr = formatLocalDate(new Date());
  const { attendance_logs, field_locations } = cols();
  const existing = await attendance_logs.findOne({ user_id: req.user.id, work_date: todayStr });

  if (existing && existing.check_in_at) {
    return res.status(409).json({ error: 'You have already started your shift today' });
  }

  const settings = await getSettingsMap();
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

  const attId = existing ? existing.id : await getNextId('attendance_logs');
  const doc = {
    id: attId,
    user_id: req.user.id,
    work_date: todayStr,
    work_mode: workMode,
    planned_destination: resolvedDestination,
    customer_name: cleanCustomerName,
    customer_phone: cleanCustomerPhone,
    customer_address: cleanCustomerAddress,
    check_in_at: nowIso,
    check_in_lat: latNum,
    check_in_lng: lngNum,
    check_in_address: resolvedAddress,
    within_office_geofence: withinGeofence,
    distance_from_office_m: distanceMeters,
    check_out_at: null,
    check_out_lat: null,
    check_out_lng: null,
    check_out_address: null,
    work_out_note: null,
    status,
    work_minutes: 0,
    check_in_photo: cleanPhoto,
    check_out_photo: null,
    created_at: existing?.created_at || nowIso,
    updated_at: nowIso,
  };

  if (existing) {
    await attendance_logs.updateOne({ id: existing.id }, { $set: doc });
  } else {
    await attendance_logs.insertOne(doc);
  }

  if (workMode === 'field' && hasCoords) {
    const stopId = await getNextId('field_locations');
    await field_locations.insertOne({
      id: stopId,
      user_id: req.user.id,
      attendance_id: attId,
      work_date: todayStr,
      visit_type: 'shift_start',
      destination_name: resolvedDestination,
      customer_name: cleanCustomerName,
      customer_phone: cleanCustomerPhone,
      customer_address: cleanCustomerAddress,
      purpose: 'Started field shift',
      latitude: latNum,
      longitude: lngNum,
      accuracy_m: null,
      photo_url: cleanPhoto,
      recorded_at: nowIso,
    });
  }

  const created = await attendance_logs.findOne({ id: attId }, { projection: { _id: 0 } });
  const stops = await field_locations
    .find({ attendance_id: attId }, { projection: { _id: 0 } })
    .sort({ recorded_at: 1, id: 1 })
    .toArray();

  res.status(201).json({ log: created, stops });
});

router.post('/check-out', authenticate, async (req, res) => {
  const { latitude, longitude, address, workOutNote, photo } = req.body || {};
  const cleanPhoto = typeof photo === 'string' && photo.startsWith('data:image/') ? photo : null;
  const todayStr = formatLocalDate(new Date());
  const { attendance_logs, field_locations } = cols();

  const existing = await attendance_logs.findOne({ user_id: req.user.id, work_date: todayStr });

  if (!existing || !existing.check_in_at) {
    return res.status(400).json({ error: 'You have not started your shift today' });
  }

  if (existing.check_out_at) {
    return res.status(409).json({ error: 'You have already clocked out for today' });
  }

  const isFieldDuty = existing.work_mode === 'field' || req.user.work_type === 'field';
  const hasCoords = isValidCoord(latitude, longitude);

  if (isFieldDuty && !hasCoords) {
    return res.status(400).json({
      error: 'Live GPS location is strictly mandatory to clock out from field duty. Please turn ON location.',
    });
  }

  const nowIso = new Date().toISOString();
  const workMinutes = calculateWorkMinutes(existing.check_in_at, nowIso);
  const latNum = hasCoords ? Number(latitude) : null;
  const lngNum = hasCoords ? Number(longitude) : null;

  let resolvedAddress = String(address || '').trim() || existing.customer_address;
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

  await attendance_logs.updateOne(
    { id: existing.id },
    {
      $set: {
        check_out_at: nowIso,
        check_out_lat: latNum,
        check_out_lng: lngNum,
        check_out_address: resolvedAddress,
        work_out_note: workOutNote ? String(workOutNote).trim() : null,
        work_minutes: workMinutes,
        check_out_photo: cleanPhoto,
        updated_at: nowIso,
      },
    }
  );

  if (existing.work_mode === 'field' && hasCoords) {
    const stopId = await getNextId('field_locations');
    await field_locations.insertOne({
      id: stopId,
      user_id: req.user.id,
      attendance_id: existing.id,
      work_date: todayStr,
      visit_type: 'shift_end',
      destination_name: existing.planned_destination || resolvedAddress || 'Field Shift End',
      customer_name: existing.customer_name,
      customer_phone: existing.customer_phone,
      customer_address: existing.customer_address,
      purpose: workOutNote ? String(workOutNote).trim() : 'Work completed and clocked out',
      latitude: latNum,
      longitude: lngNum,
      accuracy_m: null,
      photo_url: cleanPhoto,
      recorded_at: nowIso,
    });
  }

  const updated = await attendance_logs.findOne({ id: existing.id }, { projection: { _id: 0 } });
  const stops = await field_locations
    .find({ attendance_id: existing.id }, { projection: { _id: 0 } })
    .sort({ recorded_at: 1, id: 1 })
    .toArray();

  res.json({ log: updated, stops });
});

async function queryFilteredLogs(req) {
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

  const { users, attendance_logs } = cols();

  const userFilter = {};
  if (req.user.role === 'employee') {
    userFilter.id = req.user.id;
  } else if (userId && userId !== 'all') {
    userFilter.id = Number(userId);
  } else if (req.user.role === 'manager') {
    userFilter.department = req.user.department;
  } else if (department && department !== 'all') {
    userFilter.department = department;
  }

  const matchedUsers = await users
    .find(userFilter, { projection: { _id: 0, password_hash: 0 } })
    .toArray();
  const userMap = Object.fromEntries(matchedUsers.map((u) => [u.id, u]));
  const allowedUserIds = matchedUsers.map((u) => u.id);

  if (allowedUserIds.length === 0) return [];

  const attFilter = {
    user_id: { $in: allowedUserIds },
    work_date: { $gte: startDate, $lte: endDate },
  };
  if (workMode && workMode !== 'all') attFilter.work_mode = workMode;
  if (status && status !== 'all') attFilter.status = status;

  let logs = await attendance_logs
    .find(attFilter, { projection: { _id: 0 } })
    .sort({ work_date: -1, check_in_at: -1, id: -1 })
    .limit(500)
    .toArray();

  logs = logs.map((l) => {
    const u = userMap[l.user_id] || {};
    return {
      ...l,
      user_name: u.name || 'Staff',
      employee_code: u.employee_code || '',
      department: u.department || '',
      job_title: u.job_title || '',
      work_type: u.work_type || 'field',
    };
  });

  if (search && String(search).trim()) {
    const term = String(search).trim().toLowerCase();
    logs = logs.filter((l) =>
      [l.user_name, l.employee_code, l.planned_destination, l.customer_name, l.customer_phone]
        .some((v) => String(v || '').toLowerCase().includes(term))
    );
  }

  return logs;
}

router.get('/', authenticate, async (req, res) => {
  const logs = await queryFilteredLogs(req);
  const { field_locations } = cols();

  const attIds = logs.map((l) => l.id).filter(Boolean);
  const stopsByAtt = {};
  if (attIds.length > 0) {
    const allStops = await field_locations
      .find({ attendance_id: { $in: attIds } }, { projection: { _id: 0 } })
      .sort({ recorded_at: 1, id: 1 })
      .toArray();
    for (const s of allStops) {
      if (!stopsByAtt[s.attendance_id]) stopsByAtt[s.attendance_id] = [];
      stopsByAtt[s.attendance_id].push(s);
    }
  }

  const settings = await getSettingsMap();
  const fuelRate = Number(settings.fuel_rate_per_km || 6);

  const enrichedLogs = logs.map((l) => {
    const s = stopsByAtt[l.id] || [];
    const distKm =
      l.shortest_path_km !== undefined && l.shortest_path_km !== null
        ? Number(l.shortest_path_km)
        : calculateRouteDistanceKm(l.check_in_lat, l.check_in_lng, s, l.check_out_lat, l.check_out_lng);

    const lastCompleted = s.filter((st) => st.visit_type === 'completed').slice(-1)[0] || null;
    const lastActive = s.filter((st) => ['heading_to', 'arrived'].includes(st.visit_type)).slice(-1)[0] || null;
    const hasCompletedWithoutOngoing =
      !l.check_out_at &&
      lastCompleted &&
      (!lastActive || new Date(lastCompleted.recorded_at) >= new Date(lastActive.recorded_at));

    const effectiveCheckOutAt = l.check_out_at || (hasCompletedWithoutOngoing ? lastCompleted.recorded_at : null);
    const effectiveWorkMinutes =
      l.work_minutes !== undefined && l.work_minutes !== null
        ? l.work_minutes
        : effectiveCheckOutAt && l.check_in_at
        ? Math.max(0, Math.round((new Date(effectiveCheckOutAt) - new Date(l.check_in_at)) / 60000))
        : null;

    return {
      ...l,
      stops_count: s.length,
      distance_km: distKm,
      travel_allowance: Math.round(distKm * fuelRate),
      fuel_rate_per_km: fuelRate,
      effective_check_out_at: effectiveCheckOutAt,
      effective_work_minutes: effectiveWorkMinutes,
    };
  });

  res.json({ logs: enrichedLogs });
});

router.get('/:id/detail', authenticate, async (req, res) => {
  const attId = Number(req.params.id);
  const { attendance_logs, users, field_locations } = cols();

  const rawLog = await attendance_logs.findOne({ id: attId }, { projection: { _id: 0 } });
  if (!rawLog) {
    return res.status(404).json({ error: 'Record not found' });
  }

  if (req.user.role === 'employee' && rawLog.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const staffUser = await users.findOne({ id: rawLog.user_id }, { projection: { _id: 0, password_hash: 0 } });
  const log = {
    ...rawLog,
    user_name: staffUser?.name || 'Staff',
    employee_code: staffUser?.employee_code || '',
    phone: staffUser?.phone || '',
    department: staffUser?.department || '',
    job_title: staffUser?.job_title || '',
  };

  const stops = await field_locations
    .find({ attendance_id: log.id }, { projection: { _id: 0 } })
    .sort({ recorded_at: 1, id: 1 })
    .toArray();

  const settings = await getSettingsMap();
  const hqLat = Number(settings.office_lat);
  const hqLng = Number(settings.office_lng);
  const hasHq = isValidCoord(hqLat, hqLng);
  const hqCoord = hasHq ? { lat: hqLat, lng: hqLng } : null;

  const totalDistanceKm = await calculateShortestPathRouteKm(
    log.check_in_lat,
    log.check_in_lng,
    stops,
    log.check_out_lat,
    log.check_out_lng,
    hqCoord
  );

  try {
    await attendance_logs.updateOne({ id: log.id }, { $set: { shortest_path_km: totalDistanceKm } });
  } catch (_) {}

  const calcHqKm = (lat, lng) =>
    hasHq && isValidCoord(lat, lng)
      ? Number((haversineMeters(hqLat, hqLng, Number(lat), Number(lng)) / 1000).toFixed(1))
      : null;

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
      hopKm = await getShortestRoadKm(prevCoord.lat, prevCoord.lng, Number(s.latitude), Number(s.longitude));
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
      finalHopKm = await getShortestRoadKm(prevCoord.lat, prevCoord.lng, Number(log.check_out_lat), Number(log.check_out_lng));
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

  const officeSessions = [];
  if (log.check_in_at) {
    const startStops = stops.filter((s) => ['shift_start', 'heading_to', 'arrived'].includes(s.visit_type));
    const endStops = stops.filter((s) => s.visit_type === 'completed');

    if (startStops.length === 0) {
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

router.get('/export.csv', authenticate, async (req, res) => {
  const rows = await queryFilteredLogs(req);
  const { field_locations } = cols();
  const attIds = rows.map((r) => r.id).filter(Boolean);
  const counts = {};
  if (attIds.length > 0) {
    const allStops = await field_locations
      .find({ attendance_id: { $in: attIds } }, { projection: { attendance_id: 1 } })
      .toArray();
    for (const s of allStops) {
      counts[s.attendance_id] = (counts[s.attendance_id] || 0) + 1;
    }
  }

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
        r.user_name,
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
        counts[r.id] || 0,
        r.work_minutes ? `${Math.floor(r.work_minutes / 60)}h ${r.work_minutes % 60}m` : '0m',
        r.work_out_note || '',
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="trackdesk-attendance.csv"');
  res.send(lines.join('\r\n'));
});

export default router;
