import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Download, MapPin, Printer, Search, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, downloadAuthorizedCsv } from '../lib/api';
import {
  addDaysInput,
  formatDateInput,
  formatDuration,
  formatReadableDate,
  formatTime,
} from '../lib/format';
import StatusBadge from '../components/StatusBadge';
import AttendanceMapModal from '../components/AttendanceMapModal';

export default function AttendancePage() {
  const { user, settings } = useAuth();
  const isPrivileged = user?.role === 'admin';

  const todayStr = formatDateInput();
  const [startDate, setStartDate] = useState(() => addDaysInput(todayStr, -14));
  const [endDate, setEndDate] = useState(todayStr);
  const [workMode, setWorkMode] = useState('all');
  const [status, setStatus] = useState('all');
  const [department, setDepartment] = useState('all');
  const [selectedUserId, setSelectedUserId] = useState('all');
  const [search, setSearch] = useState('');

  const [logs, setLogs] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  // Map Modal State
  const [mapModalRecord, setMapModalRecord] = useState(null);
  const [loadingMapId, setLoadingMapId] = useState(null);

  // Leave Requests State (Admin approval)
  const [leaves, setLeaves] = useState([]);
  const [decidingLeaveId, setDecidingLeaveId] = useState(null);
  const [loginLogs, setLoginLogs] = useState([]);

  const buildQs = useCallback(() => {
    const params = new URLSearchParams({
      startDate,
      endDate,
      workMode,
      status,
      department,
      userId: selectedUserId,
    });
    if (search.trim()) params.set('search', search.trim());
    return params.toString();
  }, [startDate, endDate, workMode, status, department, selectedUserId, search]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/attendance?${buildQs()}`);
      setLogs(res.logs || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [buildQs]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const loadLeaves = useCallback(() => {
    if (!isPrivileged) return;
    apiFetch('/leaves')
      .then((res) => setLeaves(res.leaves || []))
      .catch(() => {});
  }, [isPrivileged]);

  useEffect(() => {
    if (!isPrivileged) return;
    apiFetch('/users')
      .then((res) => {
        setDepartments(res.departments || []);
        setStaffList(res.users || []);
      })
      .catch(() => {});
    apiFetch('/auth/login-logs')
      .then((res) => setLoginLogs(res.logs || []))
      .catch(() => {});
    loadLeaves();
  }, [isPrivileged, loadLeaves]);

  const handleLeaveDecision = async (leaveId, decision) => {
    setDecidingLeaveId(leaveId);
    try {
      await apiFetch(`/leaves/${leaveId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: decision }),
      });
      loadLeaves();
      loadLogs();
    } catch (err) {
      setError(err.message);
    } finally {
      setDecidingLeaveId(null);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await downloadAuthorizedCsv(
        `/attendance/export.csv?${buildQs()}`,
        `trackdesk-attendance-${startDate}-to-${endDate}.csv`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleOpenMap = async (row) => {
    setLoadingMapId(row.id);
    try {
      const detailRes = await apiFetch(`/attendance/${row.id}/detail`);
      setMapModalRecord({
        ...row,
        ...detailRes.log,
        stops: detailRes.stops || [],
        totalDistanceKm: detailRes.totalDistanceKm ?? row.distance_km ?? 0,
        travelAllowance: detailRes.travelAllowance ?? row.travel_allowance ?? 0,
        fuelRatePerKm: detailRes.fuelRatePerKm ?? row.fuel_rate_per_km ?? 6,
        timeline: detailRes.timeline || [],
        officeSessions: detailRes.officeSessions || [],
      });
    } catch {
      setMapModalRecord(row);
    } finally {
      setLoadingMapId(null);
    }
  };

  const { employeeSummary, periodTotals } = useMemo(() => {
    const byUser = {};
    let totalMinutes = 0;
    let totalKm = 0;
    let totalAllowance = 0;
    let presentCount = 0;
    let absentCount = 0;

    for (const row of logs) {
      const uid = row.user_id || row.employee_code || row.user_name;
      if (!byUser[uid]) {
        byUser[uid] = {
          uid,
          name: row.user_name || 'Staff',
          code: row.employee_code || '',
          department: row.department || '',
          present: 0,
          late: 0,
          halfDay: 0,
          absent: 0,
          minutes: 0,
          km: 0,
          allowance: 0,
        };
      }
      const entry = byUser[uid];
      if (row.status === 'present') {
        entry.present += 1;
        presentCount += 1;
      } else if (row.status === 'late') {
        entry.late += 1;
        presentCount += 1;
      } else if (row.status === 'half_day') {
        entry.halfDay += 1;
      } else if (row.status === 'absent') {
        entry.absent += 1;
        absentCount += 1;
      }
      const mins = Number(row.work_minutes || 0);
      const km = Number(row.distance_km || 0);
      const allow = Number(row.travel_allowance || 0);
      entry.minutes += mins;
      entry.km += km;
      entry.allowance += allow;

      totalMinutes += mins;
      totalKm += km;
      totalAllowance += allow;
    }

    return {
      employeeSummary: Object.values(byUser).sort((a, b) => a.name.localeCompare(b.name)),
      periodTotals: {
        logs: logs.length,
        presentCount,
        absentCount,
        totalMinutes,
        totalKm: Number(totalKm.toFixed(1)),
        totalAllowance: Math.round(totalAllowance),
      },
    };
  }, [logs]);

  const handleThisMonth = () => {
    const nowDate = new Date();
    const firstOfMonth = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-01`;
    setStartDate(firstOfMonth);
    setEndDate(todayStr);
  };

  return (
    <div className="space-y-5">
      <div className="hidden print-only border-b border-slate-300 pb-4">
        <h1 className="text-lg font-semibold text-slate-900">
          {settings?.org_name || 'TrackDesk'} — Attendance &amp; Field Report
        </h1>
        <p className="text-xs text-slate-600">
          Period: {formatReadableDate(startDate)} to {formatReadableDate(endDate)}
        </p>
      </div>

      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Attendance &amp; Reports
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Review office check-ins, field destinations, shift hours, and export reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleThisMonth}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 shadow-2xs"
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>This Month</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 shadow-2xs"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 shadow-2xs"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {isPrivileged && leaves.length > 0 && (
        <div className="no-print rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800">
              Leave &amp; Half-Day Requests ({leaves.filter((l) => l.status === 'pending').length} Pending)
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
            {leaves.slice(0, 6).map((lv) => (
              <div
                key={lv.id}
                className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{lv.user_name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        lv.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : lv.status === 'rejected'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {lv.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium text-indigo-700">
                    {formatReadableDate(lv.leave_date)} · {lv.leave_type === 'half_day' ? 'Half Day' : 'Full Day'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600">{lv.reason}</p>
                </div>

                {lv.status === 'pending' && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={decidingLeaveId === lv.id}
                      onClick={() => handleLeaveDecision(lv.id, 'approved')}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={decidingLeaveId === lv.id}
                      onClick={() => handleLeaveDecision(lv.id, 'rejected')}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-60"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {employeeSummary.length > 0 && (
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                Employee-wise Period Summary ({formatReadableDate(startDate)} – {formatReadableDate(endDate)})
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                Total Hours: {formatDuration(periodTotals.totalMinutes)}
              </span>
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                Total KM: {periodTotals.totalKm} km
              </span>
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                Total Allowance: ₹{periodTotals.totalAllowance}
              </span>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Employee</th>
                  <th className="px-2 py-2 font-medium text-center">Present</th>
                  <th className="px-2 py-2 font-medium text-center">Late</th>
                  <th className="px-2 py-2 font-medium text-center">Half Day</th>
                  <th className="px-2 py-2 font-medium text-center">Absent</th>
                  <th className="px-2 py-2 font-medium text-right">Total Hours</th>
                  <th className="px-2 py-2 font-medium text-right">Total KM</th>
                  <th className="pl-2 py-2 font-medium text-right">Travel Allowance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employeeSummary.map((emp) => (
                  <tr key={emp.uid} className="hover:bg-slate-50/60">
                    <td className="py-2 pr-3">
                      <span className="font-semibold text-slate-900">{emp.name}</span>{' '}
                      <span className="text-[11px] text-slate-400">{emp.code}</span>
                    </td>
                    <td className="px-2 py-2 text-center font-semibold text-emerald-700">{emp.present}</td>
                    <td className="px-2 py-2 text-center font-semibold text-amber-700">{emp.late}</td>
                    <td className="px-2 py-2 text-center font-semibold text-slate-700">{emp.halfDay}</td>
                    <td className="px-2 py-2 text-center font-semibold text-rose-700">{emp.absent}</td>
                    <td className="px-2 py-2 text-right tabular-nums font-medium text-slate-700">
                      {formatDuration(emp.minutes)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums font-mono text-indigo-700">
                      {Number(emp.km.toFixed(1))} km
                    </td>
                    <td className="pl-2 py-2 text-right tabular-nums font-bold text-emerald-700">
                      ₹{Math.round(emp.allowance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isPrivileged && loginLogs.length > 0 && (
        <div className="no-print rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-800 mb-2.5">
            Recent Staff Login Locations
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {loginLogs.slice(0, 6).map((lg) => (
              <div key={lg.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 truncate">{lg.user_name}</span>
                  <span className="text-[10px] font-mono text-slate-500 shrink-0">
                    {formatTime(lg.logged_in_at)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600 line-clamp-2">
                  📍 {lg.address || 'Location not shared'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="no-print flex flex-wrap items-end gap-3 rounded-lg border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div>
          <label className="block text-[11px] font-medium text-slate-500">From</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="mt-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500">To</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="mt-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>

        {isPrivileged && (
          <div>
            <label className="block text-[11px] font-medium text-slate-500">Employee</label>
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="mt-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="all">All employees</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.employee_code})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-medium text-slate-500">Work Mode</label>
          <select
            value={workMode}
            onChange={(e) => setWorkMode(e.target.value)}
            className="mt-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            <option value="all">All modes</option>
            <option value="office">Work from Office</option>
            <option value="field">Field Work</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500">Status</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="mt-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            <option value="all">All statuses</option>
            <option value="present">On Time</option>
            <option value="late">Late</option>
          </select>
        </div>

        {user?.role === 'admin' && (
          <div>
            <label className="block text-[11px] font-medium text-slate-500">Department</label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="mt-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="all">All departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        )}

        {isPrivileged && (
          <div className="flex-1 min-w-[180px]">
            <label className="block text-[11px] font-medium text-slate-500">Search</label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Staff name or destination..."
                className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] print-container">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Employee</th>
                <th className="px-4 py-3 font-medium">Mode</th>
                <th className="px-4 py-3 font-medium">Customer Location &amp; Address</th>
                <th className="px-4 py-3 font-medium">Clock In</th>
                <th className="px-4 py-3 font-medium">Clock Out</th>
                <th className="px-4 py-3 font-medium">Hours</th>
                <th className="px-4 py-3 font-medium">Distance (KM)</th>
                <th className="px-4 py-3 font-medium">Daily Status</th>
                <th className="px-4 py-3 font-medium text-right">Day Journey</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                    Loading logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                    No attendance logs found for these filters.
                  </td>
                </tr>
              ) : (
                logs.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums text-slate-900">
                      {formatReadableDate(row.work_date)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{row.user_name}</p>
                      <p className="text-[11px] text-slate-500">
                        {row.employee_code} · {row.department}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={row.work_mode} />
                    </td>
                    <td className="max-w-xs px-4 py-3 text-slate-700">
                      {(() => {
                        const primary = row.planned_destination || row.check_in_address || '—';
                        const secondary = [row.customer_address, row.check_in_address].find(
                          (addr) => addr && addr.trim() !== primary.trim()
                        );
                        return (
                          <>
                            <p className="truncate font-medium text-slate-900">{primary}</p>
                            {secondary && (
                              <p className="truncate text-[11px] text-slate-500">{secondary}</p>
                            )}
                          </>
                        );
                      })()}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">
                      {formatTime(row.check_in_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">
                      {formatTime(row.check_out_at || row.effective_check_out_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">
                      {formatDuration(row.work_minutes ?? row.effective_work_minutes)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums font-semibold text-slate-700">
                      {row.distance_km > 0 ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 font-mono">
                            🚗 {row.distance_km} km
                          </span>
                          <span className="inline-flex items-center rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            ₹{row.travel_allowance ?? 0}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400 text-xs font-mono">0.0 km</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleOpenMap(row)}
                        title="Click to view daily working hours, KM distance & journey timeline"
                        className="group inline-flex items-center gap-1 cursor-pointer transition hover:scale-105 focus:outline-none"
                      >
                        <StatusBadge value={row.status} />
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenMap(row)}
                        disabled={loadingMapId === row.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-400 hover:bg-indigo-50/50 hover:text-indigo-600 transition shadow-2xs"
                      >
                        <MapPin className="h-3.5 w-3.5 text-indigo-500" />
                        <span>{loadingMapId === row.id ? 'Loading...' : 'Timeline & KM'}</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Map Modal */}
      {mapModalRecord && (
        <AttendanceMapModal
          record={mapModalRecord}
          onClose={() => setMapModalRecord(null)}
        />
      )}
    </div>
  );
}
