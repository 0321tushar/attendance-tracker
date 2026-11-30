import bcrypt from 'bcryptjs';
import { db, initSchema, setSetting } from './db.js';
import { addDays, formatLocalDate } from './utils/date.js';

export function seedDatabase({ force = false } = {}) {
  if (force) {
    db.exec(`
      DROP TABLE IF EXISTS field_locations;
      DROP TABLE IF EXISTS attendance_logs;
      DROP TABLE IF EXISTS users;
      DROP TABLE IF EXISTS settings;
    `);
  }
  initSchema();

  const existing = db.prepare('SELECT COUNT(*) AS count FROM attendance_logs').get().count;
  if (existing > 0 && !force) {
    return false;
  }

  const runSeed = db.transaction(() => {
    setSetting('org_name', process.env.ORG_NAME || 'Meridian Services');
    setSetting('shift_start', process.env.SHIFT_START_TIME || '09:30');
    setSetting('grace_minutes', process.env.GRACE_MINUTES || '15');
    setSetting('office_name', process.env.OFFICE_NAME || 'Meridian HQ — Connaught Place');
    setSetting('office_lat', process.env.OFFICE_LAT || '28.6315');
    setSetting('office_lng', process.env.OFFICE_LNG || '77.2167');
    setSetting('office_radius_m', process.env.OFFICE_RADIUS_M || '500');

    const passwordHash = bcrypt.hashSync('Password123!', 10);

    const staff = [
      {
        employee_code: 'EMP-001',
        name: 'Aarav Mehta',
        email: 'admin@meridian.demo',
        role: 'admin',
        work_type: 'office',
        department: 'Operations',
        job_title: 'Operations Director',
        phone: '+91 98110 21401',
      },
      {
        employee_code: 'EMP-002',
        name: 'Priya Nair',
        email: 'priya@meridian.demo',
        role: 'employee',
        work_type: 'hybrid',
        department: 'Field Services',
        job_title: 'Field Operations Lead',
        phone: '+91 98110 21402',
      },
      {
        employee_code: 'EMP-003',
        name: 'Rohan Kapoor',
        email: 'field@meridian.demo',
        role: 'employee',
        work_type: 'field',
        department: 'Field Services',
        job_title: 'Field Service Engineer',
        phone: '+91 98110 21403',
      },
      {
        employee_code: 'EMP-004',
        name: 'Ananya Verma',
        email: 'office@meridian.demo',
        role: 'employee',
        work_type: 'office',
        department: 'Operations',
        job_title: 'Dispatch Coordinator',
        phone: '+91 98110 21404',
      },
    ];

    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (
        employee_code, name, email, password_hash, role,
        work_type, department, job_title, phone
      ) VALUES (
        @employee_code, @name, @email, @password_hash, @role,
        @work_type, @department, @job_title, @phone
      )
    `);

    const userMap = {};
    for (const s of staff) {
      let existingUser = db
        .prepare('SELECT id FROM users WHERE lower(email) = lower(?) OR employee_code = ?')
        .get(s.email, s.employee_code);
      if (!existingUser) {
        insertUser.run({ ...s, password_hash: passwordHash });
        existingUser = db
          .prepare('SELECT id FROM users WHERE lower(email) = lower(?) OR employee_code = ?')
          .get(s.email, s.employee_code);
      }
      if (existingUser) {
        userMap[s.email] = existingUser.id;
      }
    }

    const todayStr = formatLocalDate(new Date());
    const makeIso = (dateStr, h, m) => {
      const [y, mo, d] = dateStr.split('-').map(Number);
      return new Date(y, mo - 1, d, h, m, 0, 0).toISOString();
    };

    const insertAtt = db.prepare(`
      INSERT OR IGNORE INTO attendance_logs (
        user_id, work_date, work_mode, planned_destination,
        customer_name, customer_phone, customer_address,
        check_in_at, check_in_lat, check_in_lng, check_in_address,
        within_office_geofence, distance_from_office_m,
        check_out_at, check_out_lat, check_out_lng, check_out_address,
        work_out_note, status, work_minutes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertLoc = db.prepare(`
      INSERT INTO field_locations (
        user_id, attendance_id, work_date, visit_type,
        destination_name, customer_name, customer_phone, customer_address,
        purpose, latitude, longitude, accuracy_m, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const rohanId = userMap['field@meridian.demo'];
    const ananyaId = userMap['office@meridian.demo'];

    // 1. Sample Present Field Day (2 Offices with realistic time & KM)
    if (rohanId) {
      const d1 = addDays(todayStr, -1);
      const res1 = insertAtt.run(
        rohanId,
        d1,
        'field',
        'Noida Sector 62 — Stellar IT Park',
        'Sneha Bhatia',
        '+91 98711 55230',
        'Plot C-24, Stellar IT Park, Sector 62, Noida',
        makeIso(d1, 9, 30),
        28.6304,
        77.241,
        'ITO Transit Hub, New Delhi',
        null,
        null,
        makeIso(d1, 16, 30),
        28.6279,
        77.3649,
        'Plot C-24, Stellar IT Park, Sector 62, Noida',
        'Both office visits completed',
        'present',
        420
      );
      if (res1.changes > 0) {
        insertLoc.run(
          rohanId,
          res1.lastInsertRowid,
          d1,
          'shift_start',
          'ITO Transit Hub',
          'Meridian Dispatch',
          '+91 98110 21404',
          'Vikas Marg, ITO, New Delhi',
          '1st Office work started',
          28.6304,
          77.241,
          15,
          makeIso(d1, 9, 30)
        );
        insertLoc.run(
          rohanId,
          res1.lastInsertRowid,
          d1,
          'completed',
          'ITO Transit Hub',
          'Meridian Dispatch',
          '+91 98110 21404',
          'Vikas Marg, ITO, New Delhi',
          '1st Office work completed',
          28.6304,
          77.241,
          15,
          makeIso(d1, 12, 15)
        );
        insertLoc.run(
          rohanId,
          res1.lastInsertRowid,
          d1,
          'arrived',
          'Noida Sector 62 — Stellar IT Park',
          'Sneha Bhatia',
          '+91 98711 55230',
          'Plot C-24, Stellar IT Park, Sector 62, Noida',
          '2nd Office client setup',
          28.6279,
          77.3649,
          14,
          makeIso(d1, 12, 45)
        );
        insertLoc.run(
          rohanId,
          res1.lastInsertRowid,
          d1,
          'completed',
          'Noida Sector 62 — Stellar IT Park',
          'Sneha Bhatia',
          '+91 98711 55230',
          'Plot C-24, Stellar IT Park, Sector 62, Noida',
          '2nd Office work completed',
          28.6279,
          77.3649,
          14,
          makeIso(d1, 16, 30)
        );
      }

      // 2. Sample Absent Day
      const d3 = addDays(todayStr, -3);
      insertAtt.run(
        rohanId,
        d3,
        'field',
        'Absent / Leave',
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        'On leave',
        'absent',
        0
      );
    }

    // 3. Sample Present Office Day
    if (ananyaId) {
      const d2 = addDays(todayStr, -2);
      insertAtt.run(
        ananyaId,
        d2,
        'office',
        'Meridian HQ — Connaught Place',
        null,
        null,
        null,
        makeIso(d2, 9, 20),
        28.6315,
        77.2167,
        'Meridian HQ — Connaught Place',
        1,
        20,
        makeIso(d2, 18, 10),
        28.6315,
        77.2167,
        'Meridian HQ — Connaught Place',
        'Office shift completed',
        'present',
        530
      );
    }
  });

  runSeed();
  return true;
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const force = process.argv.includes('--force');
  const seeded = seedDatabase({ force });
  console.log(seeded ? 'Database seeded successfully.' : 'Database already initialized.');
}
