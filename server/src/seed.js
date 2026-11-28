import bcrypt from 'bcryptjs';
import { db, initSchema, setSetting } from './db.js';
import { addDays, formatLocalDate, isWeekend } from './utils/date.js';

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
        employee_code: 'EMP-003B',
        name: 'Rohan Kapoor (Staff)',
        email: 'employee@meridian.demo',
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
      {
        employee_code: 'EMP-005',
        name: 'Vikram Joshi',
        email: 'vikram@meridian.demo',
        role: 'employee',
        work_type: 'field',
        department: 'Field Services',
        job_title: 'Senior Field Technician',
        phone: '+91 98110 21405',
      },
      {
        employee_code: 'EMP-006',
        name: 'Neha Kulkarni',
        email: 'neha@meridian.demo',
        role: 'employee',
        work_type: 'field',
        department: 'Field Sales',
        job_title: 'Territory Account Executive',
        phone: '+91 98110 21406',
      },
      {
        employee_code: 'EMP-007',
        name: 'Kabir Sharma',
        email: 'kabir@meridian.demo',
        role: 'employee',
        work_type: 'office',
        department: 'Field Sales',
        job_title: 'Territory Coordinator',
        phone: '+91 98110 21407',
      },
      {
        employee_code: 'EMP-008',
        name: 'Meera Iyer',
        email: 'meera@meridian.demo',
        role: 'employee',
        work_type: 'field',
        department: 'Field Services',
        job_title: 'Site Inspection Specialist',
        phone: '+91 98110 21408',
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

    const seenUserIds = new Set();
    const userIds = [];
    for (const s of staff) {
      let existingUser = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?) OR employee_code = ?').get(s.email, s.employee_code);
      if (!existingUser) {
        insertUser.run({ ...s, password_hash: passwordHash });
        existingUser = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?) OR employee_code = ?').get(s.email, s.employee_code);
      }
      if (existingUser && !seenUserIds.has(existingUser.id)) {
        seenUserIds.add(existingUser.id);
        userIds.push({ id: existingUser.id, ...s });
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

    const sampleCustomers = [
      {
        location: 'DLF CyberHub, Gurugram',
        name: 'Rajesh Malhotra',
        phone: '+91 98102 44120',
        address: 'Tower B, 4th Floor, DLF CyberHub, Phase 2, Gurugram',
      },
      {
        location: 'Noida Sector 62 Tech Park',
        name: 'Sneha Bhatia',
        phone: '+91 98711 55230',
        address: 'Plot C-24, Stellar IT Park, Sector 62, Noida',
      },
      {
        location: 'Okhla Industrial Estate',
        name: 'Manish Arora',
        phone: '+91 98188 73910',
        address: 'Block B-19, Okhla Phase II, New Delhi',
      },
    ];

    for (let offset = 14; offset >= 1; offset--) {
      const dateStr = addDays(todayStr, -offset);
      if (isWeekend(dateStr)) continue;

      userIds.forEach((u, idx) => {
        const isField = u.work_type === 'field';
        const mode = isField ? 'field' : 'office';
        const isAbsent = (offset + idx) % 11 === 0;
        const isLate = !isAbsent && ((offset + idx) % 5 === 0);
        const inH = 9;
        const inM = isLate ? 52 : 12 + ((idx * 4 + offset) % 24);
        const outH = 18;
        const outM = 10 + ((idx * 3 + offset) % 25);
        const inIso = isAbsent ? null : makeIso(dateStr, inH, inM);
        const outIso = isAbsent ? null : makeIso(dateStr, outH, outM);
        const mins = isAbsent ? 0 : Math.round((new Date(outIso) - new Date(inIso)) / 60000);

        const cust = sampleCustomers[(idx + offset) % sampleCustomers.length];
        const lat = isAbsent ? null : (isField ? 28.5355 + idx * 0.02 : 28.6316);
        const lng = isAbsent ? null : (isField ? 77.265 + idx * 0.025 : 77.2169);
        const addr = isAbsent ? null : (isField ? cust.address : 'Meridian HQ — Connaught Place');

        const status = isAbsent ? 'absent' : (isLate ? 'late' : 'present');

        const res = insertAtt.run(
          u.id,
          dateStr,
          mode,
          isAbsent ? 'Absent / Leave' : (isField ? cust.location : 'Head office operations'),
          isAbsent ? null : (isField ? cust.name : null),
          isAbsent ? null : (isField ? cust.phone : null),
          isAbsent ? null : (isField ? cust.address : null),
          inIso,
          lat,
          lng,
          addr,
          isField || isAbsent ? null : 1,
          isField || isAbsent ? null : 45,
          outIso,
          lat,
          lng,
          addr,
          isAbsent ? 'Unplanned leave' : 'Day completed and verified',
          status,
          mins
        );

        if (isField && !isAbsent && res.changes > 0) {
          insertLoc.run(
            u.id,
            res.lastInsertRowid,
            dateStr,
            'arrived',
            cust.location,
            cust.name,
            cust.phone,
            cust.address,
            'Scheduled inspection & follow-up',
            lat,
            lng,
            18,
            makeIso(dateStr, 11, 30)
          );
        }
      });
    }

    // Today: Aarav (Admin) - In Office HQ
    insertAtt.run(
      userIds[0].id,
      todayStr,
      'office',
      'Meridian HQ',
      null,
      null,
      null,
      makeIso(todayStr, 9, 14),
      28.6318,
      77.2169,
      'Meridian HQ — Connaught Place',
      1,
      40,
      null,
      null,
      null,
      null,
      null,
      'present',
      0
    );

    // Today: Priya (Manager) - In Office HQ
    insertAtt.run(
      userIds[1].id,
      todayStr,
      'office',
      'Meridian HQ',
      null,
      null,
      null,
      makeIso(todayStr, 9, 22),
      28.6313,
      77.2171,
      'Meridian HQ — Connaught Place',
      1,
      45,
      null,
      null,
      null,
      null,
      null,
      'present',
      0
    );

    // Today: Rohan (field@meridian.demo) left unchecked-in to test Field Clock-In with Customer Name/Phone/Address/Location

    // Today: Ananya (office@meridian.demo) - Checked in at HQ
    insertAtt.run(
      userIds[3].id,
      todayStr,
      'office',
      'Dispatch Desk — HQ',
      null,
      null,
      null,
      makeIso(todayStr, 9, 20),
      28.6316,
      77.2165,
      'Meridian HQ — Connaught Place',
      1,
      25,
      null,
      null,
      null,
      null,
      null,
      'present',
      0
    );

    // Today: Vikram (Field Technician) - Active Field Route with customer details
    const vikramAtt = insertAtt.run(
      userIds[4].id,
      todayStr,
      'field',
      'DLF CyberHub — Tower B',
      'Rajesh Malhotra',
      '+91 98102 44120',
      'Tower B, 4th Floor, DLF CyberHub, Phase 2, Gurugram',
      makeIso(todayStr, 9, 28),
      28.6139,
      77.209,
      'Central Depot Pickup',
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      'present',
      0
    );
    insertLoc.run(
      userIds[4].id,
      vikramAtt.lastInsertRowid,
      todayStr,
      'shift_start',
      'Central Equipment Depot',
      'Suresh Rawat (Depot Lead)',
      '+91 98111 30421',
      'Plot 12, Paharganj Central Depot, New Delhi',
      'Collected hardware kit for Gurugram clients',
      28.6139,
      77.209,
      15,
      makeIso(todayStr, 9, 28)
    );
    insertLoc.run(
      userIds[4].id,
      vikramAtt.lastInsertRowid,
      todayStr,
      'arrived',
      'Vasant Kunj Logistics Hub',
      'Karan Oberoi',
      '+91 98104 88321',
      'Sector B Pocket 7, Vasant Kunj, New Delhi',
      'Equipment calibration check completed',
      28.5293,
      77.1525,
      12,
      makeIso(todayStr, 10, 45)
    );
    insertLoc.run(
      userIds[4].id,
      vikramAtt.lastInsertRowid,
      todayStr,
      'heading_to',
      'DLF CyberHub — Tower B',
      'Rajesh Malhotra',
      '+91 98102 44120',
      'Tower B, 4th Floor, DLF CyberHub, Phase 2, Gurugram',
      'Heading to client server room installation',
      28.495,
      77.0895,
      18,
      makeIso(todayStr, 12, 10)
    );

    // Today: Neha (Field Sales) - Active Field Route in Noida
    const nehaAtt = insertAtt.run(
      userIds[5].id,
      todayStr,
      'field',
      'Noida Sector 62 — Stellar IT Park',
      'Sneha Bhatia',
      '+91 98711 55230',
      'Plot C-24, Stellar IT Park, Sector 62, Noida',
      makeIso(todayStr, 9, 51),
      28.6304,
      77.241,
      'ITO Transit Hub',
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      'late',
      0
    );
    insertLoc.run(
      userIds[5].id,
      nehaAtt.lastInsertRowid,
      todayStr,
      'shift_start',
      'ITO Transit Hub',
      'Meridian Dispatch',
      '+91 98110 21404',
      'Vikas Marg Approach, ITO, New Delhi',
      'Departed for East NCR client visits',
      28.6304,
      77.241,
      20,
      makeIso(todayStr, 9, 51)
    );
    insertLoc.run(
      userIds[5].id,
      nehaAtt.lastInsertRowid,
      todayStr,
      'arrived',
      'Noida Sector 18 — Apex Plaza',
      'Amit Khanna',
      '+91 98990 11842',
      'Suite 308, Apex Plaza, Sector 18, Noida',
      'Contract renewal demo with Apex Group',
      28.5708,
      77.3261,
      14,
      makeIso(todayStr, 11, 20)
    );
    insertLoc.run(
      userIds[5].id,
      nehaAtt.lastInsertRowid,
      todayStr,
      'heading_to',
      'Noida Sector 62 — Stellar IT Park',
      'Sneha Bhatia',
      '+91 98711 55230',
      'Plot C-24, Stellar IT Park, Sector 62, Noida',
      'Next stop: 2:00 PM onboarding presentation',
      28.6279,
      77.3649,
      16,
      makeIso(todayStr, 12, 35)
    );

    // Today: Kabir (Manager) - In Office HQ
    insertAtt.run(
      userIds[6].id,
      todayStr,
      'office',
      'Meridian HQ',
      null,
      null,
      null,
      makeIso(todayStr, 9, 10),
      28.6317,
      77.2166,
      'Meridian HQ — Connaught Place',
      1,
      28,
      null,
      null,
      null,
      null,
      null,
      'present',
      0
    );

    // Today: Meera (Site Inspection) - Completed early inspection
    const meeraAtt = insertAtt.run(
      userIds[7].id,
      todayStr,
      'field',
      'Okhla Industrial Estate Phase II',
      'Manish Arora',
      '+91 98188 73910',
      'Block B-19, Okhla Industrial Estate Phase II, New Delhi',
      makeIso(todayStr, 8, 45),
      28.5672,
      77.21,
      'AIIMS South Ring Point',
      null,
      null,
      makeIso(todayStr, 12, 20),
      28.5358,
      77.2732,
      'Block B-19, Okhla Industrial Estate Phase II, New Delhi',
      'Morning audit signed off; shift completed.',
      'present',
      215
    );
    insertLoc.run(
      userIds[7].id,
      meeraAtt.lastInsertRowid,
      todayStr,
      'shift_start',
      'South Ring Dispatch Point',
      'Manish Arora',
      '+91 98188 73910',
      'Block B-19, Okhla Phase II, New Delhi',
      'Morning audit departure',
      28.5672,
      77.21,
      12,
      makeIso(todayStr, 8, 45)
    );
    insertLoc.run(
      userIds[7].id,
      meeraAtt.lastInsertRowid,
      todayStr,
      'shift_end',
      'Okhla Industrial Estate Phase II',
      'Manish Arora',
      '+91 98188 73910',
      'Block B-19, Okhla Phase II, New Delhi',
      'Safety & compliance inspection completed',
      28.5358,
      77.2732,
      10,
      makeIso(todayStr, 12, 20)
    );
  });

  runSeed();
  return true;
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const force = process.argv.includes('--force');
  const seeded = seedDatabase({ force });
  console.log(seeded ? 'Database seeded successfully.' : 'Database already initialized.');
}
