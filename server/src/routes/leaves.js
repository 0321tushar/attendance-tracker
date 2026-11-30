import express from 'express';
import { db } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = express.Router();

// List leave requests (employees see their own; admin/manager see team requests)
router.get('/', authenticate, (req, res) => {
  let rows;
  if (req.user.role === 'employee') {
    rows = db
      .prepare(`
        SELECT l.*, u.name AS user_name, u.employee_code, u.department
        FROM leave_requests l
        JOIN users u ON u.id = l.user_id
        WHERE l.user_id = ?
        ORDER BY l.leave_date DESC, l.id DESC
        LIMIT 50
      `)
      .all(req.user.id);
  } else {
    rows = db
      .prepare(`
        SELECT l.*, u.name AS user_name, u.employee_code, u.department
        FROM leave_requests l
        JOIN users u ON u.id = l.user_id
        ORDER BY CASE WHEN l.status = 'pending' THEN 0 ELSE 1 END, l.leave_date DESC, l.id DESC
        LIMIT 100
      `)
      .all();
  }

  res.json({ leaves: rows });
});

// Employee submits a Leave or Half-Day request
router.post('/', authenticate, (req, res) => {
  const { leaveDate, leaveType = 'full_day', reason } = req.body || {};

  if (!leaveDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(leaveDate))) {
    return res.status(400).json({ error: 'Valid leave date (YYYY-MM-DD) is required' });
  }
  if (!['full_day', 'half_day'].includes(leaveType)) {
    return res.status(400).json({ error: 'Leave type must be full_day or half_day' });
  }
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    return res.status(400).json({ error: 'Please enter a reason for your leave request' });
  }

  const existing = db
    .prepare("SELECT id FROM leave_requests WHERE user_id = ? AND leave_date = ? AND status != 'rejected'")
    .get(req.user.id, leaveDate);
  if (existing) {
    return res.status(409).json({ error: 'You already have a leave request for this date' });
  }

  const result = db
    .prepare(`
      INSERT INTO leave_requests (user_id, leave_date, leave_type, reason, status)
      VALUES (?, ?, ?, ?, 'pending')
    `)
    .run(req.user.id, leaveDate, leaveType, cleanReason);

  const created = db
    .prepare(`
      SELECT l.*, u.name AS user_name, u.employee_code, u.department
      FROM leave_requests l
      JOIN users u ON u.id = l.user_id
      WHERE l.id = ?
    `)
    .get(result.lastInsertRowid);

  res.status(201).json({ leave: created });
});

// Admin approves or rejects a leave request; approval auto-updates attendance_logs
router.patch('/:id', authenticate, requireRole('admin', 'manager'), (req, res) => {
  const { status, reviewNote = '' } = req.body || {};
  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Status must be approved or rejected' });
  }

  const leave = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(req.params.id);
  if (!leave) {
    return res.status(404).json({ error: 'Leave request not found' });
  }

  const applyDecision = db.transaction(() => {
    db.prepare(`
      UPDATE leave_requests
      SET status = ?, reviewed_by = ?, review_note = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(status, req.user.id, String(reviewNote || '').trim() || null, leave.id);

    if (status === 'approved') {
      const attStatus = leave.leave_type === 'half_day' ? 'half_day' : 'absent';
      const noteText =
        leave.leave_type === 'half_day'
          ? `Approved Half-Day: ${leave.reason}`
          : `Approved Leave: ${leave.reason}`;

      const existingAtt = db
        .prepare('SELECT id FROM attendance_logs WHERE user_id = ? AND work_date = ?')
        .get(leave.user_id, leave.leave_date);

      if (existingAtt) {
        db.prepare(`
          UPDATE attendance_logs
          SET status = ?, work_out_note = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(attStatus, noteText, existingAtt.id);
      } else {
        const staffUser = db.prepare('SELECT work_type FROM users WHERE id = ?').get(leave.user_id);
        const mode = staffUser?.work_type === 'field' ? 'field' : 'office';
        db.prepare(`
          INSERT INTO attendance_logs (
            user_id, work_date, work_mode, planned_destination,
            work_out_note, status, work_minutes
          ) VALUES (?, ?, ?, ?, ?, ?, 0)
        `).run(
          leave.user_id,
          leave.leave_date,
          mode,
          leave.leave_type === 'half_day' ? 'Half-Day Leave' : 'Approved Leave',
          noteText,
          attStatus
        );
      }
    }
  });

  applyDecision();

  const updated = db
    .prepare(`
      SELECT l.*, u.name AS user_name, u.employee_code, u.department
      FROM leave_requests l
      JOIN users u ON u.id = l.user_id
      WHERE l.id = ?
    `)
    .get(leave.id);

  res.json({ leave: updated });
});

export default router;
