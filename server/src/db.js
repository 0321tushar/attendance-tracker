import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { MongoClient } from 'mongodb';

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  throw new Error('MONGODB_URI environment variable is required to connect to MongoDB Atlas');
}

const DB_NAME = process.env.MONGODB_DB_NAME || 'trackdesk';

let client;
let dbInstance;
let readyPromise;

export async function connectMongo() {
  if (dbInstance) return dbInstance;
  if (!client) {
    client = new MongoClient(MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
    });
  }
  await client.connect();
  dbInstance = client.db(DB_NAME);
  return dbInstance;
}

export function getDb() {
  if (!dbInstance) {
    throw new Error('MongoDB not initialized yet. Call ensureDbReady() first.');
  }
  return dbInstance;
}

export function cols() {
  const db = getDb();
  return {
    users: db.collection('users'),
    settings: db.collection('settings'),
    attendance_logs: db.collection('attendance_logs'),
    field_locations: db.collection('field_locations'),
    leave_requests: db.collection('leave_requests'),
    login_logs: db.collection('login_logs'),
    counters: db.collection('counters'),
  };
}

export async function getNextId(sequenceName) {
  const { counters } = cols();
  const res = await counters.findOneAndUpdate(
    { _id: sequenceName },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  return res.seq;
}

export async function initSchema() {
  const db = await connectMongo();
  const { users, settings, attendance_logs, field_locations, leave_requests, login_logs } = cols();

  await Promise.all([
    users.createIndex({ id: 1 }, { unique: true }),
    users.createIndex({ email: 1 }, { unique: true }),
    users.createIndex({ employee_code: 1 }, { unique: true }),
    settings.createIndex({ key: 1 }, { unique: true }),
    attendance_logs.createIndex({ id: 1 }, { unique: true }),
    attendance_logs.createIndex({ user_id: 1, work_date: 1 }, { unique: true }),
    attendance_logs.createIndex({ work_date: -1 }),
    field_locations.createIndex({ id: 1 }, { unique: true }),
    field_locations.createIndex({ attendance_id: 1 }),
    field_locations.createIndex({ user_id: 1, work_date: 1 }),
    leave_requests.createIndex({ id: 1 }, { unique: true }),
    leave_requests.createIndex({ user_id: 1, leave_date: 1 }),
    login_logs.createIndex({ id: 1 }, { unique: true }),
    login_logs.createIndex({ user_id: 1, logged_in_at: -1 }),
  ]);

  await ensureDefaultUsers();
  return db;
}

export async function ensureDefaultUsers() {
  const { users } = cols();
  const defaultHash = bcrypt.hashSync('Password123!', 10);

  const defaults = [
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
      employee_code: 'EMP-GAURAV',
      name: 'Gaurav Pandey',
      email: 'pandeygaurav9801@gmail.com',
      role: 'admin',
      work_type: 'office',
      department: 'Management',
      job_title: 'System Administrator',
      phone: '+91 98010 00000',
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
  ];

  for (const u of defaults) {
    const existing = await users.findOne({ email: u.email.toLowerCase() });
    if (!existing) {
      const id = await getNextId('users');
      try {
        await users.insertOne({
          id,
          employee_code: u.employee_code,
          name: u.name,
          email: u.email.toLowerCase(),
          password_hash: defaultHash,
          role: u.role,
          work_type: u.work_type,
          department: u.department,
          job_title: u.job_title,
          phone: u.phone,
          status: 'active',
          created_at: new Date().toISOString(),
        });
      } catch (_) {}
    }
  }
}

export async function getSettingsMap() {
  const { settings } = cols();
  const rows = await settings.find({}).toArray();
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

export async function setSetting(key, value) {
  const { settings } = cols();
  await settings.updateOne(
    { key },
    { $set: { key, value: String(value) } },
    { upsert: true }
  );
}

export async function ensureDbReady(seedFn) {
  if (!readyPromise) {
    readyPromise = (async () => {
      await initSchema();
      if (seedFn) {
        await seedFn({ force: false });
      }
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}
