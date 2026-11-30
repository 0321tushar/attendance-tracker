import express from 'express';
import { cols, getNextId } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = express.Router();

async function attachUsers(leaveDocs) {
  const { users } = cols();
  const userIds = [...new Set(leaveDocs.map((l) => l.user_id))];
  const userList = userIds.length
    ? await users.find({ id: { $in: userIds } }, { projection: { _id: 0, id: 1, name: 1, employee_code: 1, department: 1 } }).toArray()
    : [];
  const uMap = Object.fromEntries(userList.map((u) => [u.id, u]));

  return leaveDocs.map((l) => {
    const { _id, ...rest } = l;
    const u = uMap[l.user_id] || {};
    return {
      ...rest,
      user_name: u.name || 'Staff',
      employee_code: u.employee_code || '',
      department: u.department || '',
    };
  });
}

router.get('/', authenticate, async (req, res) => {
  const { leave_requests } = cols();

  if (req.user.role === 'employee') {
    const docs = await leave_requests
      .find({ user_id: req.user.id })
      .sort({ leave_date: -1, id: -1 })
      .limit(50)
      .toArray();
    return res.json({ leaves: await attachUsers(docs) });
  }

  const docs = await leave_requests
    .find({})
    .sort({ leave_date: -1, id: -1 })
    .limit(100)
    .toArray();

  // Put pending requests first
  docs.sort((a, b) => {
    const pa = a.status === 'pending' ? 0 : 1;
    const pb = b.status === 'pending' ? 0 : 1;
    if (pa !== pb) return pa - pb;
    if (a.leave_date !== b.leave_date) return b.leave_date.localeCompare(a.leave_date);
    return b.id - a.id;
  });

  res.json({ leaves: await attachUsers(docs) });
});

router.post('/', authenticate, async (req, res) => {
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

  const { leave_requests } = cols();
  const existing = await leave_requests.findOne({
    user_id: req.user.id,
    leave_date: leaveDate,
    status: { $ne: 'rejected' },
  });
  if (existing) {
    return res.status(409).json({ error: 'You already have a leave request for this date' });
  }

  const id = await getNextId('leave_requests');
  const nowIso = new Date().toISOString();
  const doc = {
    id,
    user_id: req.user.id,
    leave_date: leaveDate,
    leave_type: leaveType,
    reason: cleanReason,
    status: 'pending',
    reviewed_by: null,
    review_note: null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  await leave_requests.insertOne(doc);
  const [enriched] = await attachUsers([doc]);
  res.status(201).json({ leave: enriched });
});

router.patch('/:id', authenticate, requireRole('admin', 'manager'), async (req, res) => {
  const { status, reviewNote = '' } = req.body || {};
  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Status must be approved or rejected' });
  }

  const leaveId = Number(req.params.id);
  const { leave_requests, attendance_logs, users } = cols();
  const leave = await leave_requests.findOne({ id: leaveId });
  if (!leave) {
    return res.status(404).json({ error: 'Leave request not found' });
  }

  const nowIso = new Date().toISOString();
  await leave_requests.updateOne(
    { id: leaveId },
    {
      $set: {
        status,
        reviewed_by: req.user.id,
        review_note: String(reviewNote || '').trim() || null,
        updated_at: nowIso,
      },
    }
  );

  if (status === 'approved') {
    const attStatus = leave.leave_type === 'half_day' ? 'half_day' : 'absent';
    const noteText =
      leave.leave_type === 'half_day'
        ? `Approved Half-Day: ${leave.reason}`
        : `Approved Leave: ${leave.reason}`;

    const existingAtt = await attendance_logs.findOne({
      user_id: leave.user_id,
      work_date: leave.leave_date,
    });

    if (existingAtt) {
      await attendance_logs.updateOne(
        { id: existingAtt.id },
        { $set: { status: attStatus, work_out_note: noteText, updated_at: nowIso } }
      );
    } else {
      const staffUser = await users.findOne({ id: leave.user_id });
      const mode = staffUser?.work_type === 'field' ? 'field' : 'office';
      const attId = await getNextId('attendance_logs');
      await attendance_logs.insertOne({
        id: attId,
        user_id: leave.user_id,
        work_date: leave.leave_date,
        work_mode: mode,
        planned_destination: leave.leave_type === 'half_day' ? 'Half-Day Leave' : 'Approved Leave',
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
        work_out_note: noteText,
        status: attStatus,
        work_minutes: 0,
        check_in_photo: null,
        check_out_photo: null,
        created_at: nowIso,
        updated_at: nowIso,
      });
    }
  }

  const updated = await leave_requests.findOne({ id: leaveId });
  const [enriched] = await attachUsers([updated]);
  res.json({ leave: enriched });
});

export default router;
