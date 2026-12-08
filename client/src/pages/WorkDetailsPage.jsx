import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Crosshair,
  ExternalLink,
  Flag,
  LogOut,
  Map,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { VISIT_TYPE_LABELS, formatDuration, formatTime } from '../lib/format';
import AttendanceMapModal from '../components/AttendanceMapModal';

export default function WorkDetailsPage() {
  const { settings } = useAuth();
  const [todayData, setTodayData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mapModalOpen, setMapModalOpen] = useState(false);

  const loadToday = useCallback(async () => {
    try {
      const res = await apiFetch('/attendance/today');
      setTodayData(res);
    } catch (_) {
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadToday();
  }, [loadToday]);

  const todayLog = todayData?.log;
  const stops = todayData?.stops || [];
  const activeStops = stops.filter((s) => s.visit_type !== 'shift_end');
  const latestStop = activeStops.length > 0 ? activeStops[activeStops.length - 1] : null;
  const isTaskInProgress = Boolean(
    todayLog && !todayLog.check_out_at && (!latestStop || latestStop.visit_type !== 'completed')
  );
  const currentDest =
    latestStop?.destination_name ||
    todayLog?.planned_destination ||
    todayLog?.check_in_address ||
    'Assigned Site';
  const currentCustAddress =
    latestStop?.customer_address || todayLog?.customer_address || todayLog?.check_in_address || '';

  const completedSessionByStopId = {};
  if (todayLog?.check_in_at) {
    let sessionStart = todayLog.check_in_at;
    let sessionLabel = todayLog.planned_destination || todayLog.check_in_address || '1st Work';
    let sessionIndex = 1;
    for (const stop of activeStops) {
      if (stop.visit_type === 'heading_to' || stop.visit_type === 'arrived') {
        sessionStart = stop.recorded_at;
        sessionLabel = stop.destination_name || `Work ${sessionIndex}`;
      } else if (stop.visit_type === 'completed') {
        const startMs = new Date(sessionStart).getTime();
        const endMs = new Date(stop.recorded_at).getTime();
        const durationMinutes =
          Number.isFinite(startMs) && Number.isFinite(endMs)
            ? Math.max(0, Math.round((endMs - startMs) / 60000))
            : 0;
        completedSessionByStopId[stop.id] = {
          index: sessionIndex,
          label: stop.destination_name || sessionLabel,
          startTime: sessionStart,
          endTime: stop.recorded_at,
          durationMinutes,
        };
        sessionIndex += 1;
        sessionStart = stop.recorded_at;
      }
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-64 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-44 animate-pulse rounded-xl bg-slate-200" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Work Details &amp; Timeline</h1>
          <p className="text-xs text-slate-500">
            Customer location, contact person, shift status, and today&apos;s complete work timeline.
          </p>
        </div>
        <button
          type="button"
          onClick={loadToday}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {!todayLog ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          No work started yet today. Go to <strong>My Shift &amp; Overview</strong> and click{' '}
          <strong>Work Start</strong>.
        </div>
      ) : (
        <>
          {/* Customer Location, Contact Person & Shift Status */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-2xs">
              <p className="text-slate-500">
                {todayLog.work_mode === 'office'
                  ? 'Work from Office — Desk / Task'
                  : 'Customer Location (Where to go)'}
              </p>
              <p className="mt-1 font-semibold text-slate-900">
                {todayLog.planned_destination || todayLog.check_in_address || '—'}
              </p>
              {todayLog.work_mode === 'office' && todayLog.check_in_address && (
                <p className="mt-0.5 text-[11px] text-slate-500">{todayLog.check_in_address}</p>
              )}
              {todayLog.customer_address && (
                <p className="mt-0.5 text-[11px] text-slate-500">{todayLog.customer_address}</p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-2xs">
              <p className="text-slate-500">
                {todayLog.work_mode === 'field' ? 'Contact Person' : 'Office Verification'}
              </p>
              {todayLog.work_mode === 'field' ? (
                <div className="mt-1">
                  <p className="font-semibold text-slate-900">{todayLog.customer_name || '—'}</p>
                  {todayLog.customer_phone && (
                    <a
                      href={`tel:${todayLog.customer_phone}`}
                      className="mt-0.5 inline-flex items-center gap-1 tabular-nums text-[11px] font-medium text-blue-600 hover:underline"
                    >
                      <Phone className="h-3 w-3" />
                      <span>{todayLog.customer_phone}</span>
                    </a>
                  )}
                </div>
              ) : (
                <p className="mt-1 font-semibold text-slate-900">
                  {todayLog.within_office_geofence === 1
                    ? `Inside HQ (${todayLog.distance_from_office_m}m away)`
                    : todayLog.within_office_geofence === 0
                    ? `Outside HQ (${todayLog.distance_from_office_m}m away)`
                    : 'Office Check-In'}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-2xs">
              <p className="text-slate-500">Shift Status</p>
              <p className="mt-1 font-semibold text-slate-900">
                {todayLog.check_out_at
                  ? `Ended at ${formatTime(todayLog.check_out_at)}`
                  : 'Active — clock out when work is over'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {stops.length} {stops.length === 1 ? 'stop' : 'stops'} logged
              </p>
            </div>
          </div>

          {/* Today's Work & Field Journey Timeline */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Clock className="h-4 w-4 text-slate-500" />
                  <span>Today&apos;s Work &amp; Field Journey Timeline</span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Chronological timeline of your shifts, customer sites, checkpoints, and completions.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                  {stops.length + (todayLog.check_in_at ? 1 : 0)} timeline events
                </span>
                <button
                  type="button"
                  onClick={() => setMapModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  <Map className="h-3.5 w-3.5" />
                  <span>View Map</span>
                </button>
              </div>
            </div>

            <div className="relative mt-5 pl-7">
              <div className="absolute bottom-3 left-3 top-3 w-0.5 bg-slate-200" />
              <div className="space-y-5">
                {/* Step 1: Shift Start */}
                <div className="relative flex items-start gap-3">
                  <div className="absolute -left-7 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white ring-4 ring-white shadow-sm">
                    <Flag className="h-3 w-3" />
                  </div>
                  <div className="flex-1 rounded-lg border border-slate-100 bg-slate-50/60 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          Work Started
                        </span>
                        <span className="font-semibold text-slate-900">
                          {todayLog.planned_destination || todayLog.check_in_address || settings?.office_name}
                        </span>
                      </div>
                      <span className="font-medium tabular-nums text-slate-500">
                        {formatTime(todayLog.check_in_at)}
                      </span>
                    </div>
                    {todayLog.check_in_address && (
                      <p className="mt-1 text-[11px] text-slate-500">{todayLog.check_in_address}</p>
                    )}
                    {todayLog.check_in_lat && todayLog.check_in_lng && (
                      <a
                        href={`https://www.google.com/maps?q=${todayLog.check_in_lat},${todayLog.check_in_lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline"
                      >
                        <span>GPS: {todayLog.check_in_lat}, {todayLog.check_in_lng}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Stops */}
                {stops.map((stop) => {
                  if (stop.visit_type === 'shift_start') return null;
                  const isCompleted = stop.visit_type === 'completed';
                  const isHeading = stop.visit_type === 'heading_to';
                  const isArrived = stop.visit_type === 'arrived';
                  const isShiftEnd = stop.visit_type === 'shift_end';

                  return (
                    <div key={stop.id} className="relative flex items-start gap-3">
                      <div
                        className={`absolute -left-7 flex h-6 w-6 items-center justify-center rounded-full text-white ring-4 ring-white shadow-sm ${
                          isCompleted
                            ? 'bg-emerald-600'
                            : isHeading
                            ? 'bg-blue-600'
                            : isArrived
                            ? 'bg-indigo-600'
                            : isShiftEnd
                            ? 'bg-slate-800'
                            : 'bg-slate-500'
                        }`}
                      >
                        {isCompleted ? (
                          <Check className="h-3 w-3" />
                        ) : isHeading ? (
                          <Navigation className="h-3 w-3" />
                        ) : isArrived ? (
                          <MapPin className="h-3 w-3" />
                        ) : (
                          <Crosshair className="h-3 w-3" />
                        )}
                      </div>

                      <div
                        className={`flex-1 rounded-lg border p-3.5 text-xs ${
                          isCompleted
                            ? 'border-emerald-200 bg-emerald-50/40'
                            : isHeading
                            ? 'border-blue-200 bg-blue-50/40'
                            : 'border-slate-100 bg-slate-50/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-semibold ${
                                isCompleted
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : isHeading
                                  ? 'bg-blue-100 text-blue-800'
                                  : isArrived
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {VISIT_TYPE_LABELS[stop.visit_type] || stop.visit_type}
                            </span>
                            <span className="font-semibold text-slate-900">{stop.destination_name}</span>
                          </div>
                          <div className="flex items-center gap-2 font-medium tabular-nums text-slate-500">
                            {isCompleted && completedSessionByStopId[stop.id] ? (
                              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                {formatTime(completedSessionByStopId[stop.id].startTime)} →{' '}
                                {formatTime(completedSessionByStopId[stop.id].endTime)} ·{' '}
                                {formatDuration(completedSessionByStopId[stop.id].durationMinutes)}
                              </span>
                            ) : (
                              <span>{formatTime(stop.recorded_at)}</span>
                            )}
                            <a
                              href={`https://www.google.com/maps?q=${stop.latitude},${stop.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 text-[11px] text-blue-600 hover:underline"
                            >
                              <span>Map</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                        {stop.customer_address && (
                          <p className="mt-1 text-[11px] text-slate-500">{stop.customer_address}</p>
                        )}
                        {stop.purpose && (
                          <p className="mt-1 text-[11px] text-slate-600 italic">Remarks: {stop.purpose}</p>
                        )}
                      </div>
                    </div>
                  );
                })}

                {!todayLog.check_out_at && isTaskInProgress && (
                  <div className="relative flex items-start gap-3">
                    <div className="absolute -left-7 flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white ring-4 ring-blue-100 shadow-sm animate-pulse">
                      <Navigation className="h-3 w-3" />
                    </div>
                    <div className="flex-1 rounded-lg border border-dashed border-blue-300 bg-blue-50/30 p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-blue-900">Currently Working Here</span>
                        <span className="text-[11px] font-medium text-blue-600">In Progress</span>
                      </div>
                      <p className="mt-1 font-medium text-slate-800">{currentDest}</p>
                      {currentCustAddress && (
                        <p className="mt-0.5 text-[11px] text-slate-500">{currentCustAddress}</p>
                      )}
                    </div>
                  </div>
                )}

                {todayLog.check_out_at && (
                  <div className="relative flex items-start gap-3">
                    <div className="absolute -left-7 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-white ring-4 ring-white shadow-sm">
                      <LogOut className="h-3 w-3" />
                    </div>
                    <div className="flex-1 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">Shift Ended</span>
                        <span className="font-medium tabular-nums text-slate-500">
                          {formatTime(todayLog.check_out_at)}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700">
                        Total Hours Worked: <strong>{formatDuration(todayLog.work_minutes)}</strong>
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {mapModalOpen && todayLog && (
        <AttendanceMapModal
          record={{ ...todayLog, stops }}
          onClose={() => setMapModalOpen(false)}
        />
      )}
    </div>
  );
}
