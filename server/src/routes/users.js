import bcrypt from 'bcryptjs';
import express from 'express';
import { cols, getNextId, getSettingsMap, setSetting } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = express.Router();

const SAFE_PROJECTION = { _id: 0, password_hash: 0 };

router.get('/', authenticate, requireRole('admin'), async (req, res) => {
  const { department = 'all', search = '' } = req.query;
  const { users } = cols();

  const filter = {};
  if (department && department !== 'all') {
    filter.department = department;
  }
  if (search && String(search).trim()) {
    const regex = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { name: regex },
      { email: regex },
      { employee_code: regex },
      { job_title: regex },
    ];
  }

  const list = await users
    .find(filter, { projection: SAFE_PROJECTION })
    .sort({ employee_code: 1 })
    .toArray();

  const departments = (await users.distinct('department')).filter(Boolean).sort();
  res.json({ users: list, departments });
});

router.post('/', authenticate, requireRole('admin'), async (req, res) => {
  const {
    name,
    email,
    password = 'Password123!',
    role = 'employee',
    workType = 'field',
    department,
    jobTitle,
    phone = '',
  } = req.body || {};

  if (!name?.trim() || !email?.trim() || !department?.trim() || !jobTitle?.trim()) {
    return res.status(400).json({ error: 'Name, email, department, and job title are required' });
  }
  if (!password || String(password).length < 8) {
    return res.status(400).json({ error: 'Initial password must be at least 8 characters' });
  }
  if (!['admin', 'employee'].includes(role)) {
    return res.status(400).json({ error: 'Role must be employee or admin' });
  }
  if (!['office', 'field', 'hybrid'].includes(workType)) {
    return res.status(400).json({ error: 'Invalid work type' });
  }

  const { users } = cols();
  const cleanEmail = email.trim().toLowerCase();
  const existing = await users.findOne({ email: cleanEmail });
  if (existing) {
    return res.status(409).json({ error: 'A staff member with this email already exists' });
  }

  const id = await getNextId('users');
  const code = `EMP-${String(id).padStart(3, '0')}`;
  const hash = bcrypt.hashSync(String(password), 10);

  const doc = {
    id,
    employee_code: code,
    name: name.trim(),
    email: cleanEmail,
    password_hash: hash,
    role,
    work_type: workType,
    department: department.trim(),
    job_title: jobTitle.trim(),
    phone: phone.trim() || null,
    status: 'active',
    created_at: new Date().toISOString(),
  };

  await users.insertOne(doc);
  const { password_hash, _id, ...created } = doc;
  res.status(201).json({ user: created });
});

router.patch('/:id', authenticate, requireRole('admin'), async (req, res) => {
  const userId = Number(req.params.id);
  const { users } = cols();
  const target = await users.findOne({ id: userId });
  if (!target) {
    return res.status(404).json({ error: 'Staff member not found' });
  }

  const { name, role, workType, department, jobTitle, phone, status, resetPassword } = req.body || {};

  if (role && !['admin', 'employee'].includes(role)) {
    return res.status(400).json({ error: 'Role must be employee or admin' });
  }
  if (workType && !['office', 'field', 'hybrid'].includes(workType)) {
    return res.status(400).json({ error: 'Invalid work type' });
  }
  if (status && !['active', 'inactive'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  if (userId === req.user.id && status === 'inactive') {
    return res.status(400).json({ error: 'You cannot deactivate your own account' });
  }

  const updates = {
    name: name !== undefined ? String(name).trim() : target.name,
    role: role || target.role,
    work_type: workType || target.work_type,
    department: department !== undefined ? String(department).trim() : target.department,
    job_title: jobTitle !== undefined ? String(jobTitle).trim() : target.job_title,
    phone: phone !== undefined ? String(phone).trim() || null : target.phone,
    status: status || target.status,
  };

  if (resetPassword && String(resetPassword).length >= 8) {
    updates.password_hash = bcrypt.hashSync(String(resetPassword), 10);
  }

  await users.updateOne({ id: userId }, { $set: updates });
  const updated = await users.findOne({ id: userId }, { projection: SAFE_PROJECTION });
  res.json({ user: updated });
});

router.get('/settings/org', authenticate, async (_req, res) => {
  res.json({ settings: await getSettingsMap() });
});

router.patch('/settings/org', authenticate, requireRole('admin'), async (req, res) => {
  const {
    org_name,
    shift_start,
    grace_minutes,
    office_name,
    office_lat,
    office_lng,
    office_radius_m,
    fuel_rate_per_km,
  } = req.body || {};

  if (org_name?.trim()) await setSetting('org_name', org_name.trim());
  if (/^\d{2}:\d{2}$/.test(String(shift_start || ''))) await setSetting('shift_start', shift_start);
  if (grace_minutes !== undefined) await setSetting('grace_minutes', Math.max(0, Math.min(120, Number(grace_minutes) || 0)));
  if (office_name?.trim()) await setSetting('office_name', office_name.trim());
  if (Number.isFinite(Number(office_lat))) await setSetting('office_lat', Number(office_lat));
  if (Number.isFinite(Number(office_lng))) await setSetting('office_lng', Number(office_lng));
  if (office_radius_m !== undefined) await setSetting('office_radius_m', Math.max(50, Math.min(10000, Number(office_radius_m) || 500)));
  if (fuel_rate_per_km !== undefined && Number.isFinite(Number(fuel_rate_per_km))) {
    await setSetting('fuel_rate_per_km', Math.max(0, Math.min(200, Number(fuel_rate_per_km))));
  }

  res.json({ settings: await getSettingsMap() });
});

export default router;
