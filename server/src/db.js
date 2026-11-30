import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { DatabaseSync } from 'node:sqlite';

const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
if (nodeMajor < 22 || (nodeMajor === 22 && nodeMinor < 5)) {
  console.warn(
    `\n⚠️ TrackDesk warning: Node.js ${process.version} detected. Node.js v22.5.0+ is recommended for the built-in SQLite engine (node:sqlite).\n`
  );
}

const isVercel = Boolean(process.env.VERCEL);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDbPath = isVercel
  ? path.resolve('/tmp', 'trackdesk.db')
  : path.resolve(__dirname, '../data/trackdesk.db');
const dbPath = process.env.DB_PATH
  ? path.resolve(process.cwd(), process.env.DB_PATH)
  : defaultDbPath;

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);

// Compatibility helpers for better-sqlite3 API
db.pragma = (sql) => {
  try {
    db.exec(`PRAGMA ${sql};`);
  } catch (_) {}
};

db.transaction = (fn) => {
  return (...args) => {
    db.exec('BEGIN');
    try {
      const result = fn(...args);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
};

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function ensureColumn(tableName, columnName, columnDef) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
  }
}

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'employee')),
      work_type TEXT NOT NULL DEFAULT 'office' CHECK(work_type IN ('office', 'field', 'hybrid')),
      department TEXT NOT NULL,
      job_title TEXT NOT NULL,
      phone TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attendance_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      work_date TEXT NOT NULL,
      work_mode TEXT NOT NULL DEFAULT 'office' CHECK(work_mode IN ('office', 'field')),
      planned_destination TEXT,
      customer_name TEXT,
      customer_phone TEXT,
      customer_address TEXT,
      check_in_at TEXT,
      check_in_lat REAL,
      check_in_lng REAL,
      check_in_address TEXT,
      within_office_geofence INTEGER,
      distance_from_office_m INTEGER,
      check_out_at TEXT,
      check_out_lat REAL,
      check_out_lng REAL,
      check_out_address TEXT,
      work_out_note TEXT,
      status TEXT NOT NULL CHECK(status IN ('present', 'late', 'absent', 'half_day')),
      work_minutes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, work_date)
    );

    CREATE TABLE IF NOT EXISTS field_locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attendance_id INTEGER NOT NULL REFERENCES attendance_logs(id) ON DELETE CASCADE,
      work_date TEXT NOT NULL,
      visit_type TEXT NOT NULL DEFAULT 'checkpoint' CHECK(visit_type IN ('shift_start', 'heading_to', 'arrived', 'completed', 'checkpoint', 'shift_end')),
      destination_name TEXT NOT NULL,
      customer_name TEXT,
      customer_phone TEXT,
      customer_address TEXT,
      purpose TEXT,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      accuracy_m INTEGER,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance_logs(work_date);
    CREATE INDEX IF NOT EXISTS idx_attendance_user_date ON attendance_logs(user_id, work_date);
    CREATE INDEX IF NOT EXISTS idx_field_loc_user_date ON field_locations(user_id, work_date);
    CREATE INDEX IF NOT EXISTS idx_field_loc_att ON field_locations(attendance_id);

    CREATE TABLE IF NOT EXISTS leave_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      leave_date TEXT NOT NULL,
      leave_type TEXT NOT NULL DEFAULT 'full_day' CHECK(leave_type IN ('full_day', 'half_day')),
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      reviewed_by INTEGER REFERENCES users(id),
      review_note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_leave_req_user_date ON leave_requests(user_id, leave_date);
  `);

  ensureColumn('attendance_logs', 'customer_name', 'TEXT');
  ensureColumn('attendance_logs', 'customer_phone', 'TEXT');
  ensureColumn('attendance_logs', 'customer_address', 'TEXT');
  ensureColumn('attendance_logs', 'check_in_photo', 'TEXT');
  ensureColumn('attendance_logs', 'check_out_photo', 'TEXT');

  ensureColumn('field_locations', 'customer_name', 'TEXT');
  ensureColumn('field_locations', 'customer_phone', 'TEXT');
  ensureColumn('field_locations', 'customer_address', 'TEXT');
  ensureColumn('field_locations', 'photo_url', 'TEXT');

  ensureDefaultUsers();
}

export function ensureDefaultUsers() {
  const users = [
    {
      code: 'EMP-001',
      name: 'Aarav Mehta',
      email: 'admin@meridian.demo',
      role: 'admin',
      workType: 'office',
      dept: 'Operations',
      title: 'Operations Director',
      phone: '+91 98110 21401',
    },
    {
      code: 'EMP-GAURAV',
      name: 'Gaurav Pandey',
      email: 'pandeygaurav9801@gmail.com',
      role: 'admin',
      workType: 'office',
      dept: 'Management',
      title: 'System Administrator',
      phone: '+91 98010 00000',
    },
    {
      code: 'EMP-002',
      name: 'Priya Nair',
      email: 'priya@meridian.demo',
      role: 'employee',
      workType: 'hybrid',
      dept: 'Field Services',
      title: 'Field Operations Lead',
      phone: '+91 98110 21402',
    },
    {
      code: 'EMP-FIELD',
      name: 'Rohan Kapoor',
      email: 'field@meridian.demo',
      role: 'employee',
      workType: 'field',
      dept: 'Field Services',
      title: 'Field Service Engineer',
      phone: '+91 98110 21403',
    },
    {
      code: 'EMP-003',
      name: 'Rohan Kapoor',
      email: 'employee@meridian.demo',
      role: 'employee',
      workType: 'field',
      dept: 'Field Services',
      title: 'Field Service Engineer',
      phone: '+91 98110 21403',
    },
    {
      code: 'EMP-005',
      name: 'Ananya Verma',
      email: 'office@meridian.demo',
      role: 'employee',
      workType: 'office',
      dept: 'Operations',
      title: 'Dispatch Coordinator',
      phone: '+91 98110 21404',
    },
  ];

  const defaultHash = bcrypt.hashSync('Password123!', 10);

  for (const u of users) {
    const existing = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(u.email);
    if (!existing) {
      try {
        db.prepare(`
          INSERT INTO users (employee_code, name, email, password_hash, role, work_type, department, job_title, phone, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
        `).run(u.code, u.name, u.email, defaultHash, u.role, u.workType, u.dept, u.title, u.phone);
      } catch (_) {}
    }
  }
}

export function getSettingsMap() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {
    org_name: process.env.ORG_NAME || 'Meridian Services',
    shift_start: process.env.SHIFT_START_TIME || '09:30',
    grace_minutes: process.env.GRACE_MINUTES || '15',
    office_name: process.env.OFFICE_NAME || 'Meridian HQ — Connaught Place',
    office_lat: process.env.OFFICE_LAT || '28.6315',
    office_lng: process.env.OFFICE_LNG || '77.2167',
    office_radius_m: process.env.OFFICE_RADIUS_M || '500',
    fuel_rate_per_km: process.env.FUEL_RATE_PER_KM || '6',
  };
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

export function setSetting(key, value) {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, String(value));
}
