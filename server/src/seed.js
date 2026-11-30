import { cols, getNextId, initSchema, setSetting } from './db.js';
import { addDays, formatLocalDate } from './utils/date.js';

export async function seedDatabase({ force = false } = {}) {
  await initSchema();
  const { users, attendance_logs, field_locations, leave_requests, settings, counters } = cols();

  if (force) {
    await Promise.all([
      field_locations.deleteMany({}),
      attendance_logs.deleteMany({}),
      leave_requests.deleteMany({}),
      users.deleteMany({}),
      settings.deleteMany({}),
      counters.deleteMany({}),
    ]);
    await initSchema();
  }

  const existingLogs = await attendance_logs.countDocuments({});
  if (existingLogs > 0 && !force) {
    return false;
  }

  await setSetting('org_name', process.env.ORG_NAME || 'Meridian Services');
  await setSetting('shift_start', process.env.SHIFT_START_TIME || '09:30');
  await setSetting('grace_minutes', process.env.GRACE_MINUTES || '15');
  await setSetting('office_name', process.env.OFFICE_NAME || 'Meridian HQ — Connaught Place');
  await setSetting('office_lat', process.env.OFFICE_LAT || '28.6315');
  await setSetting('office_lng', process.env.OFFICE_LNG || '77.2167');
  await setSetting('office_radius_m', process.env.OFFICE_RADIUS_M || '500');
  await setSetting('fuel_rate_per_km', process.env.FUEL_RATE_PER_KM || '6');

  const rohan = await users.findOne({ email: 'field@meridian.demo' });
  const ananya = await users.findOne({ email: 'office@meridian.demo' });

  const todayStr = formatLocalDate(new Date());
  const makeIso = (dateStr, h, m) => {
    const [y, mo, d] = dateStr.split('-').map(Number);
    return new Date(y, mo - 1, d, h, m, 0, 0).toISOString();
  };

  if (rohan) {
    // 1. Sample Present Field Day (2 Offices with realistic time & KM)
    const d1 = addDays(todayStr, -1);
    const att1Id = await getNextId('attendance_logs');
    await attendance_logs.insertOne({
      id: att1Id,
      user_id: rohan.id,
      work_date: d1,
      work_mode: 'field',
      planned_destination: 'Noida Sector 62 — Stellar IT Park',
      customer_name: 'Sneha Bhatia',
      customer_phone: '+91 98711 55230',
      customer_address: 'Plot C-24, Stellar IT Park, Sector 62, Noida',
      check_in_at: makeIso(d1, 9, 30),
      check_in_lat: 28.6304,
      check_in_lng: 77.241,
      check_in_address: 'ITO Transit Hub, New Delhi',
      within_office_geofence: null,
      distance_from_office_m: null,
      check_out_at: makeIso(d1, 16, 30),
      check_out_lat: 28.6279,
      check_out_lng: 77.3649,
      check_out_address: 'Plot C-24, Stellar IT Park, Sector 62, Noida',
      work_out_note: 'Both office visits completed',
      status: 'present',
      work_minutes: 420,
      check_in_photo: null,
      check_out_photo: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const stops1 = [
      {
        visit_type: 'shift_start',
        destination_name: 'ITO Transit Hub',
        customer_name: 'Meridian Dispatch',
        customer_phone: '+91 98110 21404',
        customer_address: 'Vikas Marg, ITO, New Delhi',
        purpose: '1st Office work started',
        latitude: 28.6304,
        longitude: 77.241,
        accuracy_m: 15,
        recorded_at: makeIso(d1, 9, 30),
      },
      {
        visit_type: 'completed',
        destination_name: 'ITO Transit Hub',
        customer_name: 'Meridian Dispatch',
        customer_phone: '+91 98110 21404',
        customer_address: 'Vikas Marg, ITO, New Delhi',
        purpose: '1st Office work completed',
        latitude: 28.6304,
        longitude: 77.241,
        accuracy_m: 15,
        recorded_at: makeIso(d1, 12, 15),
      },
      {
        visit_type: 'arrived',
        destination_name: 'Noida Sector 62 — Stellar IT Park',
        customer_name: 'Sneha Bhatia',
        customer_phone: '+91 98711 55230',
        customer_address: 'Plot C-24, Stellar IT Park, Sector 62, Noida',
        purpose: '2nd Office client setup',
        latitude: 28.6279,
        longitude: 77.3649,
        accuracy_m: 14,
        recorded_at: makeIso(d1, 12, 45),
      },
      {
        visit_type: 'completed',
        destination_name: 'Noida Sector 62 — Stellar IT Park',
        customer_name: 'Sneha Bhatia',
        customer_phone: '+91 98711 55230',
        customer_address: 'Plot C-24, Stellar IT Park, Sector 62, Noida',
        purpose: '2nd Office work completed',
        latitude: 28.6279,
        longitude: 77.3649,
        accuracy_m: 14,
        recorded_at: makeIso(d1, 16, 30),
      },
    ];

    for (const s of stops1) {
      const stopId = await getNextId('field_locations');
      await field_locations.insertOne({
        id: stopId,
        user_id: rohan.id,
        attendance_id: att1Id,
        work_date: d1,
        photo_url: null,
        ...s,
      });
    }

    // 2. Sample Absent Day
    const d3 = addDays(todayStr, -3);
    const att3Id = await getNextId('attendance_logs');
    await attendance_logs.insertOne({
      id: att3Id,
      user_id: rohan.id,
      work_date: d3,
      work_mode: 'field',
      planned_destination: 'Absent / Leave',
      customer_name: null,
      customer_phone: null,
      customer_address: null,
      check_in_at: null,
      check_in_lat: null,
      check_in_lng: null,
      check_in_address: null,
      within_office_geofence: null,
      distance_from_office_m: null,
      check_out_at: null,
      check_out_lat: null,
      check_out_lng: null,
      check_out_address: null,
      work_out_note: 'On leave',
      status: 'absent',
      work_minutes: 0,
      check_in_photo: null,
      check_out_photo: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  }

  if (ananya) {
    // 3. Sample Present Office Day
    const d2 = addDays(todayStr, -2);
    const att2Id = await getNextId('attendance_logs');
    await attendance_logs.insertOne({
      id: att2Id,
      user_id: ananya.id,
      work_date: d2,
      work_mode: 'office',
      planned_destination: 'Meridian HQ — Connaught Place',
      customer_name: null,
      customer_phone: null,
      customer_address: null,
      check_in_at: makeIso(d2, 9, 20),
      check_in_lat: 28.6315,
      check_in_lng: 77.2167,
      check_in_address: 'Meridian HQ — Connaught Place',
      within_office_geofence: 1,
      distance_from_office_m: 20,
      check_out_at: makeIso(d2, 18, 10),
      check_out_lat: 28.6315,
      check_out_lng: 77.2167,
      check_out_address: 'Meridian HQ — Connaught Place',
      work_out_note: 'Office shift completed',
      status: 'present',
      work_minutes: 530,
      check_in_photo: null,
      check_out_photo: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  }

  return true;
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const force = process.argv.includes('--force');
  seedDatabase({ force })
    .then((seeded) => {
      console.log(seeded ? 'MongoDB seeded successfully.' : 'MongoDB already initialized.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
