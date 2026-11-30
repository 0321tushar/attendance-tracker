import jwt from 'jsonwebtoken';
import { db } from '../db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'trackdesk-dev-secret-change-in-prod';

export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      email: user.email,
      name: user.name,
      employee_code: user.employee_code,
      work_type: user.work_type,
      department: user.department,
      job_title: user.job_title,
      phone: user.phone,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

const USER_SELECT_SQL = `
  SELECT id, employee_code, name, email, role, work_type, department,
         job_title, phone, status, created_at
  FROM users
`;

export function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    let user = payload.email
      ? db.prepare(`${USER_SELECT_SQL} WHERE lower(email) = lower(?)`).get(payload.email)
      : db.prepare(`${USER_SELECT_SQL} WHERE id = ?`).get(payload.sub);

    // Serverless auto-healing: if a freshly cold-started container does not yet have
    // a dynamically created user (e.g. created by Admin in another container), restore from verified JWT
    if (!user && payload.email) {
      try {
        const code = payload.employee_code || `EMP-${payload.sub || Date.now().toString().slice(-4)}`;
        const idTaken = payload.sub
          ? db.prepare('SELECT id FROM users WHERE id = ?').get(payload.sub)
          : true;

        if (!idTaken && payload.sub) {
          db.prepare(`
            INSERT OR IGNORE INTO users (
              id, employee_code, name, email, password_hash, role,
              work_type, department, job_title, phone, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
          `).run(
            payload.sub,
            code,
            payload.name || 'Staff Member',
            payload.email,
            '$2a$10$restoredsessionplaceholderhash000000000000000000000',
            payload.role || 'employee',
            payload.work_type || 'field',
            payload.department || 'Field Services',
            payload.job_title || 'Field Executive',
            payload.phone || null
          );
        } else {
          db.prepare(`
            INSERT OR IGNORE INTO users (
              employee_code, name, email, password_hash, role,
              work_type, department, job_title, phone, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
          `).run(
            code,
            payload.name || 'Staff Member',
            payload.email,
            '$2a$10$restoredsessionplaceholderhash000000000000000000000',
            payload.role || 'employee',
            payload.work_type || 'field',
            payload.department || 'Field Services',
            payload.job_title || 'Field Executive',
            payload.phone || null
          );
        }

        user = db.prepare(`${USER_SELECT_SQL} WHERE lower(email) = lower(?)`).get(payload.email);
      } catch (_) {}
    }

    if (!user || user.status !== 'active') {
      return res.status(401).json({ error: 'Account inactive or not found' });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action' });
    }
    next();
  };
}
