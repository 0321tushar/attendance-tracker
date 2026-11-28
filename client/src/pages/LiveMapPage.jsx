import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { VISIT_TYPE_LABELS, formatDateInput, formatTime } from '../lib/format';
import StaffMap from '../components/StaffMap';
import StatusBadge from '../components/StatusBadge';

export default function LiveMapPage() {
  const [searchParams] = useSearchParams();
  const initialUserParam = Number(searchParams.get('user')) || null;

  const [workDate, setWorkDate] = useState(() => formatDateInput());
  const [dutyFilter, setDutyFilter] = useState('all');
  const [data, setData] = useState(null);
  const [selectedUserId, setSelectedUserId] = useState(initialUserParam);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLiveMap = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/locations/live?date=${encodeURIComponent(workDate)}`);
      setData(res);
      setSelectedUserId((prev) => {
        if (prev && res.staff.some((s) => s.user_id === prev)) return prev;
        const firstField = res.staff.find((s) => s.trail?.length > 0 || s.currentLat);
        return firstField?.user_id || null;
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [workDate]);

  useEffect(() => {
    loadLiveMap();
  }, [loadLiveMap]);

  const filteredStaff = (data?.staff || []).filter((s) => {
    if (dutyFilter === 'all') return true;
    return s.dutyState === dutyFilter;
  });

  const selectedPerson = (data?.staff || []).find((s) => s.user_id === selectedUserId) || null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Live Field &amp; Office Map
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Monitor who is at headquarters vs. in the field, and inspect daily field visit trails.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={workDate}
            onChange={(e) => setWorkDate(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
          />
          <select
            value={dutyFilter}
            onChange={(e) => setDutyFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            <option value="all">All staff ({data?.staff?.length || 0})</option>
            <option value="in_field">Field Work ({data?.summary?.inField || 0})</option>
            <option value="in_office">Work from Office ({data?.summary?.inOffice || 0})</option>
            <option value="completed">Work Ended ({data?.summary?.completed || 0})</option>
            <option value="not_started">Not Started ({data?.summary?.notStarted || 0})</option>
          </select>
          <button
            type="button"
            onClick={loadLiveMap}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Interactive Map */}
        <div className="space-y-3 lg:col-span-2">
          <StaffMap
            office={data?.office}
            staff={filteredStaff}
            selectedUserId={selectedUserId}
            onSelectStaff={(id) => setSelectedUserId(id)}
            heightClass="h-[480px]"
          />

          <div className="flex flex-wrap items-center gap-5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[11px] text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-900" />
              Office HQ + Geofence
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-blue-600" />
              Field Work
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600" />
              Work from Office
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-slate-600" />
              Work Ended
            </span>
          </div>
        </div>

        {/* Staff Selector & Route Timeline */}
        <div className="flex flex-col gap-4">
          <div className="rounded-lg border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Staff Roster
              </h2>
            </div>
            <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto">
              {filteredStaff.map((person) => {
                const selected = person.user_id === selectedUserId;
                return (
                  <button
                    key={person.user_id}
                    type="button"
                    onClick={() => setSelectedUserId(person.user_id)}
                    className={`flex w-full items-start justify-between gap-2 px-4 py-3 text-left transition ${
                      selected ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-900">{person.name}</p>
                      <p className="truncate text-[11px] text-slate-500">
                        {person.currentPlace || 'No location yet'}
                      </p>
                    </div>
                    <StatusBadge value={person.dutyState} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 rounded-lg border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            {selectedPerson ? (
              <>
                <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{selectedPerson.name}</h3>
                    <p className="text-xs text-slate-500">
                      {selectedPerson.job_title} · {selectedPerson.department}
                    </p>
                  </div>
                  <StatusBadge value={selectedPerson.dutyState} />
                </div>

                {selectedPerson.trail?.length > 0 ? (
                  <div className="mt-4 space-y-3">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      Route &amp; Field Stops ({selectedPerson.trail.length})
                    </p>
                    {selectedPerson.trail.map((stop, idx) => (
                      <div key={stop.id} className="border-l-2 border-blue-500 pl-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-slate-900">
                            {idx + 1}. {VISIT_TYPE_LABELS[stop.visit_type] || stop.visit_type}
                          </span>
                          <span className="tabular-nums text-[11px] text-slate-400">
                            {formatTime(stop.recorded_at)}
                          </span>
                        </div>
                        <p className="mt-0.5 font-medium text-slate-800">{stop.destination_name}</p>
                        {(stop.customer_name || stop.customer_phone) && (
                          <p className="mt-0.5 text-slate-700">
                            {stop.customer_name || '—'}
                            {stop.customer_phone && (
                              <>
                                {' · '}
                                <a
                                  href={`tel:${stop.customer_phone}`}
                                  className="tabular-nums text-blue-600 hover:underline"
                                >
                                  {stop.customer_phone}
                                </a>
                              </>
                            )}
                          </p>
                        )}
                        {stop.customer_address && (
                          <p className="text-[11px] text-slate-500">{stop.customer_address}</p>
                        )}
                        {stop.purpose && <p className="text-[11px] text-slate-500">{stop.purpose}</p>}
                        <a
                          href={`https://www.google.com/maps?q=${stop.latitude},${stop.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline"
                        >
                          <span className="tabular-nums">
                            {stop.latitude.toFixed(4)}, {stop.longitude.toFixed(4)}
                          </span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-4 space-y-2 text-xs text-slate-600">
                    <p>
                      Location:{' '}
                      <span className="font-medium text-slate-900">
                        {selectedPerson.currentPlace || 'Not checked in yet'}
                      </span>
                    </p>
                    {selectedPerson.currentCustomerName && (
                      <p>
                        Contact:{' '}
                        <span className="font-medium text-slate-900">
                          {selectedPerson.currentCustomerName}
                        </span>
                        {selectedPerson.currentCustomerPhone && (
                          <>
                            {' · '}
                            <a
                              href={`tel:${selectedPerson.currentCustomerPhone}`}
                              className="tabular-nums text-blue-600 hover:underline"
                            >
                              {selectedPerson.currentCustomerPhone}
                            </a>
                          </>
                        )}
                      </p>
                    )}
                    {selectedPerson.currentCustomerAddress && (
                      <p>
                        Address:{' '}
                        <span className="text-slate-800">
                          {selectedPerson.currentCustomerAddress}
                        </span>
                      </p>
                    )}
                    {selectedPerson.work_mode === 'office' &&
                      selectedPerson.within_office_geofence !== null && (
                        <p>
                          Office Geofence:{' '}
                          <span className="font-medium text-slate-900">
                            {selectedPerson.within_office_geofence === 1
                              ? `Verified inside HQ (${selectedPerson.distance_from_office_m}m)`
                              : `Outside HQ (${selectedPerson.distance_from_office_m}m)`}
                          </span>
                        </p>
                      )}
                    {selectedPerson.check_in_at && (
                      <p className="tabular-nums">
                        Clocked in: {formatTime(selectedPerson.check_in_at)}
                      </p>
                    )}
                    {selectedPerson.work_out_note && (
                      <p className="text-slate-500">End note: {selectedPerson.work_out_note}</p>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500">Select a staff member to view details.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
