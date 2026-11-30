import jwt from 'jsonwebtoken';
import { cols, ensureDbReady } from '../db.js';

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

export async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    await ensureDbReady();
    const payload = jwt.verify(token, JWT_SECRET);
    const { users } = cols();

    const user = payload.email
      ? await users.findOne({ email: String(payload.email).toLowerCase() }, { projection: { _id: 0, password_hash: 0 } })
      : await users.findOne({ id: Number(payload.sub) }, { projection: { _id: 0, password_hash: 0 } });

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
