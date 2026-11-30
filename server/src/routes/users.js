import bcrypt from 'bcryptjs';
import express from 'express';
import { db, getSettingsMap, setSetting } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = express.Router();

const SAFE_COLS = `
  id, employee_code, name, email, role, work_type,
  department, job_title, phone, status, created_at
`;

router.get('/', authenticate, requireRole('admin'), (req, res) => {
  const { department = 'all', search = '' } = req.query;
  const where = ['1=1'];
  const params = [];

  if (department && department !== 'all') {
    where.push('department = ?');
    params.push(department);
  }

  if (search && String(search).trim()) {
    const term = `%${String(search).trim().toLowerCase()}%`;
    where.push('(lower(name) LIKE ? OR lower(email) LIKE ? OR lower(employee_code) LIKE ? OR lower(job_title) LIKE ?)');
    params.push(term, term, term, term);
  }

  const users = db
    .prepare(`SELECT ${SAFE_COLS} FROM users WHERE ${where.join(' AND ')} ORDER BY employee_code ASC`)
    .all(...params);

  const departments = db
    .prepare('SELECT DISTINCT department FROM users ORDER BY department ASC')
    .all()
    .map((r) => r.department);

  res.json({ users, departments });
});

router.post('/', authenticate, requireRole('admin'), (req, res) => {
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

  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(email.trim());
  if (existing) {
    return res.status(409).json({ error: 'A staff member with this email already exists' });
  }

  const maxId = db.prepare('SELECT COALESCE(MAX(id), 0) AS maxId FROM users').get().maxId;
  const code = `EMP-${String(maxId + 1).padStart(3, '0')}`;
  const hash = bcrypt.hashSync(String(password), 10);

  const result = db
    .prepare(`
      INSERT INTO users (
        employee_code, name, email, password_hash, role,
        work_type, department, job_title, phone
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      code,
      name.trim(),
      email.trim().toLowerCase(),
      hash,
      role,
      workType,
      department.trim(),
      jobTitle.trim(),
      phone.trim() || null
    );

  const created = db.prepare(`SELECT ${SAFE_COLS} FROM users WHERE id = ?`).get(result.lastInsertRowid);
  res.status(201).json({ user: created });
});

router.patch('/:id', authenticate, requireRole('admin'), (req, res) => {
  const userId = Number(req.params.id);
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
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

  db.prepare(`
    UPDATE users SET
      name = ?, role = ?, work_type = ?, department = ?,
      job_title = ?, phone = ?, status = ?
    WHERE id = ?
  `).run(
    name !== undefined ? String(name).trim() : target.name,
    role || target.role,
    workType || target.work_type,
    department !== undefined ? String(department).trim() : target.department,
    jobTitle !== undefined ? String(jobTitle).trim() : target.job_title,
    phone !== undefined ? String(phone).trim() || null : target.phone,
    status || target.status,
    userId
  );

  if (resetPassword && String(resetPassword).length >= 8) {
    const hash = bcrypt.hashSync(String(resetPassword), 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, userId);
  }

  const updated = db.prepare(`SELECT ${SAFE_COLS} FROM users WHERE id = ?`).get(userId);
  res.json({ user: updated });
});

router.get('/settings/org', authenticate, (req, res) => {
  res.json({ settings: getSettingsMap() });
});

router.patch('/settings/org', authenticate, requireRole('admin'), (req, res) => {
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

  if (org_name?.trim()) setSetting('org_name', org_name.trim());
  if (/^\d{2}:\d{2}$/.test(String(shift_start || ''))) setSetting('shift_start', shift_start);
  if (grace_minutes !== undefined) setSetting('grace_minutes', Math.max(0, Math.min(120, Number(grace_minutes) || 0)));
  if (office_name?.trim()) setSetting('office_name', office_name.trim());
  if (Number.isFinite(Number(office_lat))) setSetting('office_lat', Number(office_lat));
  if (Number.isFinite(Number(office_lng))) setSetting('office_lng', Number(office_lng));
  if (office_radius_m !== undefined) setSetting('office_radius_m', Math.max(50, Math.min(10000, Number(office_radius_m) || 500)));
  if (fuel_rate_per_km !== undefined && Number.isFinite(Number(fuel_rate_per_km))) {
    setSetting('fuel_rate_per_km', Math.max(0, Math.min(200, Number(fuel_rate_per_km))));
  }

  res.json({ settings: getSettingsMap() });
});

export default router;
