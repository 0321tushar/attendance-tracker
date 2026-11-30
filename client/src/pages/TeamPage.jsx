import { useCallback, useEffect, useState } from 'react';
import { Crosshair, Pencil, Search, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';

export default function TeamPage() {
  const { user, settings, setSettings } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [tab, setTab] = useState('directory');
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [deptFilter, setDeptFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: 'Password123!',
    role: 'employee',
    workType: 'field',
    department: 'Field Services',
    jobTitle: '',
    phone: '',
    status: 'active',
  });
  const [saving, setSaving] = useState(false);

  const [policy, setPolicy] = useState({
    org_name: settings?.org_name || 'Meridian Services',
    shift_start: settings?.shift_start || '09:30',
    grace_minutes: settings?.grace_minutes || '15',
    office_name: settings?.office_name || 'Meridian HQ — Connaught Place',
    office_lat: settings?.office_lat || '28.6315',
    office_lng: settings?.office_lng || '77.2167',
    office_radius_m: settings?.office_radius_m || '500',
    fuel_rate_per_km: settings?.fuel_rate_per_km || '6',
  });

  useEffect(() => {
    if (!settings) return;
    setPolicy({
      org_name: settings.org_name || 'Meridian Services',
      shift_start: settings.shift_start || '09:30',
      grace_minutes: settings.grace_minutes || '15',
      office_name: settings.office_name || 'Meridian HQ — Connaught Place',
      office_lat: settings.office_lat || '28.6315',
      office_lng: settings.office_lng || '77.2167',
      office_radius_m: settings.office_radius_m || '500',
      fuel_rate_per_km: settings.fuel_rate_per_km || '6',
    });
  }, [settings]);

  const loadTeam = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ department: deptFilter });
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch(`/users?${qs.toString()}`);
      setUsers(res.users || []);
      setDepartments(res.departments || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [deptFilter, search]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      email: '',
      password: 'Password123!',
      role: 'employee',
      workType: 'field',
      department: 'Field Services',
      jobTitle: '',
      phone: '',
      status: 'active',
    });
    setModalOpen(true);
  };

  const openEdit = (member) => {
    setEditing(member);
    setForm({
      name: member.name,
      email: member.email,
      password: '',
      role: member.role,
      workType: member.work_type,
      department: member.department,
      jobTitle: member.job_title,
      phone: member.phone || '',
      status: member.status,
    });
    setModalOpen(true);
  };

  const handleSaveMember = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/users/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.name,
            role: form.role,
            workType: form.workType,
            department: form.department,
            jobTitle: form.jobTitle,
            phone: form.phone,
            status: form.status,
            resetPassword: form.password || undefined,
          }),
        });
        setNotice(`Updated ${form.name}.`);
      } else {
        await apiFetch('/users', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        setNotice(
          `Created account for ${form.name} (${form.email}). Share their email and initial password to sign in.`
        );
      }
      setModalOpen(false);
      await loadTeam();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSavePolicy = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const res = await apiFetch('/users/settings/org', {
        method: 'PATCH',
        body: JSON.stringify(policy),
      });
      setSettings(res.settings);
      setNotice('Office geofence and shift policy saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleUseCurrentGpsForOffice = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setPolicy((prev) => ({
        ...prev,
        office_lat: String(Number(pos.coords.latitude.toFixed(5))),
        office_lng: String(Number(pos.coords.longitude.toFixed(5))),
      }));
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Team &amp; Office Policy
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Manage office/field staff accounts, roles, and headquarters geofence coordinates.
          </p>
        </div>

        {isAdmin && tab === 'directory' && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Create employee account</span>
          </button>
        )}
      </div>

      {isAdmin && (
        <div className="flex gap-6 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setTab('directory')}
            className={`border-b-2 pb-2.5 text-xs font-medium transition ${tab === 'directory'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
          >
            Staff Directory
          </button>
          <button
            type="button"
            onClick={() => setTab('policy')}
            className={`border-b-2 pb-2.5 text-xs font-medium transition ${tab === 'policy'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
          >
            Office Geofence &amp; Shift Policy
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
          {notice}
        </div>
      )}

      {tab === 'directory' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email, or code..."
                className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>
            {isAdmin && (
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="all">All departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="px-4 py-3 font-medium">Staff Member</th>
                    <th className="px-4 py-3 font-medium">Department &amp; Title</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Work Type</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {isAdmin && <th className="px-4 py-3 font-medium text-right">Edit</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={isAdmin ? 6 : 5} className="px-4 py-10 text-center text-slate-500">
                        Loading team...
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={isAdmin ? 6 : 5} className="px-4 py-10 text-center text-slate-500">
                        No staff members found.
                      </td>
                    </tr>
                  ) : (
                    users.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {m.name}{' '}
                            <span className="ml-1 font-normal tabular-nums text-slate-400">
                              {m.employee_code}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {m.email}
                            {m.phone ? ` · ${m.phone}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-900">{m.department}</p>
                          <p className="text-[11px] text-slate-500">{m.job_title}</p>
                        </td>
                        <td className="px-4 py-3 capitalize text-slate-700">{m.role}</td>
                        <td className="px-4 py-3">
                          <StatusBadge value={m.work_type} />
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={m.status} />
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="max-w-xl rounded-lg border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <h2 className="text-sm font-semibold text-slate-900">Office Location &amp; Shift Policy</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Configure headquarters coordinates for office geofence verification and shift cutoff times.
          </p>

          <form onSubmit={handleSavePolicy} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">Organization Name</label>
              <input
                type="text"
                required
                value={policy.org_name}
                onChange={(e) => setPolicy({ ...policy, org_name: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Shift Start</label>
                <input
                  type="time"
                  required
                  value={policy.shift_start}
                  onChange={(e) => setPolicy({ ...policy, shift_start: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Grace Period (min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={policy.grace_minutes}
                  onChange={(e) => setPolicy({ ...policy, grace_minutes: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-700">
                  Headquarters Label
                </label>
                <button
                  type="button"
                  onClick={handleUseCurrentGpsForOffice}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700"
                >
                  <Crosshair className="h-3 w-3" />
                  <span>Use current GPS</span>
                </button>
              </div>
              <input
                type="text"
                required
                value={policy.office_name}
                onChange={(e) => setPolicy({ ...policy, office_name: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />

              <div className="mt-3 grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">Latitude</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={policy.office_lat}
                    onChange={(e) => setPolicy({ ...policy, office_lat: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">Longitude</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={policy.office_lng}
                    onChange={(e) => setPolicy({ ...policy, office_lng: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">Radius (m)</label>
                  <input
                    type="number"
                    min={50}
                    max={10000}
                    required
                    value={policy.office_radius_m}
                    onChange={(e) => setPolicy({ ...policy, office_radius_m: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs tabular-nums text-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600">
                  Petrol / Travel Allowance Rate (₹ per KM)
                </label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  step="0.5"
                  required
                  value={policy.fuel_rate_per_km}
                  onChange={(e) => setPolicy({ ...policy, fuel_rate_per_km: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs tabular-nums text-slate-900"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save policy'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Member Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Create Employee Account'}
        description={
          editing
            ? 'Update role, work type, status, or reset password.'
            : 'Only admins can create new accounts and issue initial login credentials.'
        }
      >
        <form onSubmit={handleSaveMember} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Full name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Work email</label>
              <input
                type="email"
                required
                disabled={Boolean(editing)}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Department</label>
              <input
                type="text"
                required
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Job title</label>
              <input
                type="text"
                required
                value={form.jobTitle}
                onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Role</label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
              >
                <option value="employee">Employee</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Work type</label>
              <select
                value={form.workType}
                onChange={(e) => setForm({ ...form, workType: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
              >
                <option value="field">Field Work</option>
                <option value="office">Work from Office</option>
                <option value="hybrid">Hybrid</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {editing ? 'Reset password (optional)' : 'Initial password'}
              </label>
              <input
                type="password"
                minLength={8}
                required={!editing}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={editing ? 'Leave blank to keep existing' : 'Min 8 characters'}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </div>
            {editing && (
              <div>
                <label className="block text-xs font-medium text-slate-700">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Create account'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
