import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  Phone,
  Plus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import {
  VISIT_TYPE_LABELS,
  formatDuration,
  formatTime,
  getGreeting,
} from '../lib/format';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';

const PRESET_LOCATIONS = [
  {
    label: 'DLF CyberHub — Gurugram',
    address: 'Tower B, 4th Floor, DLF CyberHub, Phase 2, Gurugram',
    lat: 28.495,
    lng: 77.0895,
  },
  {
    label: 'Noida Sector 62 — Tech Park',
    address: 'Plot C-24, Stellar IT Park, Sector 62, Noida',
    lat: 28.6279,
    lng: 77.3649,
  },
  {
    label: 'Okhla Industrial Estate Phase II',
    address: 'Block B-19, Okhla Industrial Estate Phase II, New Delhi',
    lat: 28.5358,
    lng: 77.2732,
  },
  {
    label: 'Meridian HQ — Connaught Place',
    address: 'Meridian HQ, Connaught Place, New Delhi',
    lat: 28.6315,
    lng: 77.2167,
  },
];

export default function DashboardPage() {
  const { user, settings, logout } = useAuth();
  const isPrivileged = user?.role === 'admin';

  const [todayData, setTodayData] = useState(null);
  const [liveTeam, setLiveTeam] = useState(null);
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  // Clock-in form state
  const [workMode, setWorkMode] = useState(() =>
    user?.work_type === 'field' ? 'field' : 'office'
  );
  const [officeWork, setOfficeWork] = useState('');
  const [plannedDestination, setPlannedDestination] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [coords, setCoords] = useState(null); // { lat, lng, label }
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Field visit modal state
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [visitForm, setVisitForm] = useState({
    visitType: 'heading_to',
    destinationName: '',
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    purpose: '',
    lat: '',
    lng: '',
  });

  // Clock-out modal state
  const [clockOutOpen, setClockOutOpen] = useState(false);
  const [workOutNote, setWorkOutNote] = useState('');
  const [logoutAfterClockOut, setLogoutAfterClockOut] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const todayRes = await apiFetch('/attendance/today');
      setTodayData(todayRes);

      if (isPrivileged) {
        const liveRes = await apiFetch('/locations/live');
        setLiveTeam(liveRes);
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [isPrivileged]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const captureBrowserGps = (onCaptured) => {
    if (!navigator.geolocation) {
      setFeedback({ type: 'error', text: 'Geolocation is not supported in this browser.' });
      return;
    }
    setLocating(true);
    setFeedback(null);

    let bestPos = null;
    let watchId = null;

    const finish = () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      setLocating(false);
      if (bestPos) {
        onCaptured(bestPos);
      } else {
        setFeedback({ type: 'error', text: 'GPS location request timed out.' });
      }
    };

    const timer = setTimeout(finish, 5000);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const acc = Math.round(pos.coords.accuracy || 9999);
        if (!bestPos || acc < bestPos.accuracyM) {
          bestPos = {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            accuracyM: acc,
          };
        }
        if (acc <= 20) {
          clearTimeout(timer);
          finish();
        }
      },
      (err) => {
        if (!bestPos) {
          clearTimeout(timer);
          if (watchId !== null) navigator.geolocation.clearWatch(watchId);
          setLocating(false);
          setFeedback({
            type: 'error',
            text: `${err.message || 'Location permission denied'}. Turn on device location service or select a preset location below.`,
          });
        }
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  };

  const handleClockIn = async (e) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    let activeCoords = coords;

    // Strict GPS Enforcement for Field Mode:
    if (workMode === 'field' && !activeCoords?.lat) {
      setFeedback({ type: 'info', text: 'Detecting live GPS location...' });
      try {
        const captured = await new Promise((resolve, reject) => {
          if (!navigator.geolocation) return reject(new Error('HTML5 Geolocation is not supported.'));
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({
              lat: Number(pos.coords.latitude.toFixed(5)),
              lng: Number(pos.coords.longitude.toFixed(5)),
              label: 'Live GPS',
            }),
            (err) => {
              let msg = 'Failed to acquire GPS location.';
              if (err.code === err.PERMISSION_DENIED) msg = 'Location permission was denied. Please allow GPS to start shift.';
              else if (err.code === err.POSITION_UNAVAILABLE) msg = 'Device GPS is turned OFF. Turn on location services.';
              else if (err.code === err.TIMEOUT) msg = 'GPS request timed out.';
              reject(new Error(msg));
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
          );
        });
        activeCoords = captured;
        setCoords(captured);
      } catch (gpsErr) {
        setFeedback({ type: 'error', text: `GPS Mandatory: ${gpsErr.message}` });
        setSubmitting(false);
        return;
      }
    }

    try {
      await apiFetch('/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          workMode,
          plannedDestination:
            workMode === 'field'
              ? plannedDestination
              : officeWork.trim() || settings?.office_name,
          customerName: workMode === 'field' ? customerName : undefined,
          customerPhone: workMode === 'field' ? customerPhone : undefined,
          customerAddress: workMode === 'field' ? customerAddress : undefined,
          latitude: activeCoords?.lat,
          longitude: activeCoords?.lng,
          address:
            workMode === 'field'
              ? customerAddress || activeCoords?.label || plannedDestination
              : activeCoords?.label || settings?.office_name,
        }),
      });
      setFeedback({ type: 'success', text: 'Shift started. Have a productive day.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogFieldVisit = async (e) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiFetch('/locations/visit', {
        method: 'POST',
        body: JSON.stringify({
          visitType: visitForm.visitType,
          destinationName: visitForm.destinationName,
          customerName: visitForm.customerName,
          customerPhone: visitForm.customerPhone,
          customerAddress: visitForm.customerAddress,
          purpose: visitForm.purpose,
          latitude: Number(visitForm.lat),
          longitude: Number(visitForm.lng),
        }),
      });
      setVisitModalOpen(false);
      setVisitForm({
        visitType: 'heading_to',
        destinationName: '',
        customerName: '',
        customerPhone: '',
        customerAddress: '',
        purpose: '',
        lat: '',
        lng: '',
      });
      setFeedback({ type: 'success', text: 'Field visit and customer details updated.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const openClockOut = (andLogout) => {
    setLogoutAfterClockOut(andLogout);
    setWorkOutNote('');
    setClockOutOpen(true);
  };

  const handleConfirmClockOut = async (e) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    let activeCoords = coords;

    // Strict GPS Enforcement for Field Clock-Out
    if (todayLog?.work_mode === 'field' && !activeCoords?.lat) {
      try {
        const captured = await new Promise((resolve, reject) => {
          if (!navigator.geolocation) return reject(new Error('HTML5 Geolocation is not supported.'));
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({
              lat: Number(pos.coords.latitude.toFixed(5)),
              lng: Number(pos.coords.longitude.toFixed(5)),
              label: 'Live GPS',
            }),
            (err) => reject(new Error(err.message || 'GPS permission denied')),
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
          );
        });
        activeCoords = captured;
      } catch (gpsErr) {
        setFeedback({ type: 'error', text: `GPS Mandatory to Clock Out: ${gpsErr.message}` });
        setSubmitting(false);
        return;
      }
    }

    try {
      await apiFetch('/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({
          latitude: activeCoords?.lat,
          longitude: activeCoords?.lng,
          address: activeCoords?.label,
          workOutNote,
        }),
      });
      setClockOutOpen(false);
      if (logoutAfterClockOut) {
        await logout();
        return;
      }
      setFeedback({ type: 'success', text: 'Work ended and clocked out cleanly.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const todayLog = todayData?.log;
  const stops = todayData?.stops || [];
  const elapsedMinutes =
    todayLog?.check_in_at && !todayLog?.check_out_at
      ? Math.max(0, Math.round((now.getTime() - new Date(todayLog.check_in_at).getTime()) / 60000))
      : todayLog?.work_minutes || 0;

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
        <div className="h-44 animate-pulse rounded-lg bg-slate-200" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            {getGreeting()}, {user?.name?.split(' ')[0]}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {now.toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })}{' '}
            · Shift starts {settings?.shift_start || '09:30'}
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-sm font-semibold tabular-nums text-slate-900">
            {now.toLocaleTimeString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: true,
            })}
          </p>
          <p className="text-[11px] text-slate-500">{settings?.office_name}</p>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
            }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Personal Workday Card */}
      <div className="rounded-lg border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              {todayLog?.check_out_at ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <Clock className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900">My Workday</h2>
                {todayLog ? (
                  <>
                    <StatusBadge value={todayLog.work_mode} />
                    <StatusBadge value={todayLog.status} />
                  </>
                ) : (
                  <StatusBadge value="not_started" />
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {!todayLog
                  ? 'Select office or field mode to begin your shift.'
                  : !todayLog.check_out_at
                    ? `Clocked in at ${formatTime(todayLog.check_in_at)} · Elapsed: ${formatDuration(
                      elapsedMinutes
                    )}`
                    : `Completed shift (${formatTime(todayLog.check_in_at)} – ${formatTime(
                      todayLog.check_out_at
                    )}) · Total: ${formatDuration(todayLog.work_minutes)}`}
              </p>
            </div>
          </div>

          {todayLog && !todayLog.check_out_at && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setVisitForm({
                    visitType: 'heading_to',
                    destinationName: '',
                    customerName: '',
                    customerPhone: '',
                    customerAddress: '',
                    purpose: '',
                    lat: String(coords?.lat || settings?.office_lat || '28.6315'),
                    lng: String(coords?.lng || settings?.office_lng || '77.2167'),
                  });
                  setVisitModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700 transition hover:bg-blue-100"
              >
                <Navigation className="h-3.5 w-3.5" />
                <span>Update field location</span>
              </button>

              <button
                type="button"
                onClick={() => openClockOut(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition hover:bg-slate-50"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>Clock out</span>
              </button>

              <button
                type="button"
                onClick={() => openClockOut(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Clock out &amp; logout</span>
              </button>
            </div>
          )}
        </div>

        {/* Not Checked In Form */}
        {!todayLog && (
          <form onSubmit={handleClockIn} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">Work mode</label>
              <div className="mt-1.5 grid max-w-md grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setWorkMode('office')}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition ${workMode === 'office'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                >
                  <Building2 className="h-4 w-4" />
                  <span>Work from Office</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWorkMode('field')}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition ${workMode === 'field'
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                >
                  <Navigation className="h-4 w-4" />
                  <span>Field Work</span>
                </button>
              </div>
            </div>

            {workMode === 'office' ? (
              <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50/50 p-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Office Location
                  </label>
                  <div className="mt-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                    <span className="font-medium text-slate-900">{settings?.office_name}</span>{' '}
                    <span className="text-slate-400">
                      (Geofence {settings?.office_radius_m || 500}m)
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Today&apos;s Office Work / Desk (optional)
                  </label>
                  <input
                    type="text"
                    value={officeWork}
                    onChange={(e) => setOfficeWork(e.target.value)}
                    placeholder="e.g. Dispatch desk, client calls, reporting"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50/50 p-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Contact Person Name (where going)
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Rajesh Malhotra"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Contact Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="e.g. +91 98102 44120"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Customer Location (Where to go)
                  </label>
                  <input
                    type="text"
                    required
                    value={plannedDestination}
                    onChange={(e) => setPlannedDestination(e.target.value)}
                    placeholder="e.g. DLF CyberHub — Tower B, Gurugram"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Full Visit Address
                  </label>
                  <input
                    type="text"
                    required
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    placeholder="e.g. Tower B, 4th Floor, DLF CyberHub, Phase 2"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>
              </div>
            )}

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <MapPin className="h-4 w-4 text-slate-500" />
                  {coords ? (
                    <span className="font-medium tabular-nums text-slate-900">
                      GPS attached: {coords.label || 'GPS'} ({coords.lat}, {coords.lng})
                    </span>
                  ) : (
                    <span className="text-slate-600">
                      Attach GPS coordinates to pin your location on the live map.
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={locating}
                    onClick={() =>
                      captureBrowserGps((g) => setCoords({ lat: g.lat, lng: g.lng, label: 'Live GPS' }))
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>{locating ? 'Locating...' : 'Capture browser GPS'}</span>
                  </button>

                  <select
                    value=""
                    onChange={(e) => {
                      const preset = PRESET_LOCATIONS.find((p) => p.label === e.target.value);
                      if (preset) {
                        setCoords({ lat: preset.lat, lng: preset.lng, label: preset.label });
                        if (workMode === 'field') {
                          if (!plannedDestination) setPlannedDestination(preset.label);
                          if (!customerAddress) setCustomerAddress(preset.address);
                        }
                      }
                    }}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="">Demo location preset...</option>
                    {PRESET_LOCATIONS.map((p) => (
                      <option key={p.label} value={p.label}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" />
                <span>{submitting ? 'Starting shift...' : 'Start Shift (Clock In)'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Active or Completed Shift Details */}
        {todayLog && (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 text-xs">
                <p className="text-slate-500">
                  {todayLog.work_mode === 'office'
                    ? 'Work from Office — Desk / Task'
                    : 'Customer Location (Where to go)'}
                </p>
                <p className="mt-1 font-medium text-slate-900">
                  {todayLog.planned_destination || todayLog.check_in_address || '—'}
                </p>
                {todayLog.work_mode === 'office' && todayLog.check_in_address && (
                  <p className="mt-0.5 text-[11px] text-slate-500">{todayLog.check_in_address}</p>
                )}
                {todayLog.customer_address && (
                  <p className="mt-0.5 text-[11px] text-slate-500">{todayLog.customer_address}</p>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 text-xs">
                <p className="text-slate-500">
                  {todayLog.work_mode === 'field' ? 'Contact Person' : 'Office Verification'}
                </p>
                {todayLog.work_mode === 'field' ? (
                  <div className="mt-1">
                    <p className="font-medium text-slate-900">
                      {todayLog.customer_name || '—'}
                    </p>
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
                  <p className="mt-1 font-medium text-slate-900">
                    {todayLog.within_office_geofence === 1
                      ? `Inside HQ (${todayLog.distance_from_office_m}m away)`
                      : todayLog.within_office_geofence === 0
                        ? `Outside HQ (${todayLog.distance_from_office_m}m away)`
                        : 'Office Check-In'}
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 text-xs">
                <p className="text-slate-500">Shift Status</p>
                <p className="mt-1 font-medium text-slate-900">
                  {todayLog.check_out_at
                    ? `Ended at ${formatTime(todayLog.check_out_at)}`
                    : 'Active — clock out when work is over'}
                </p>
                {todayLog.work_mode === 'field' && (
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {stops.length} field {stops.length === 1 ? 'stop' : 'stops'} logged
                  </p>
                )}
              </div>
            </div>

            {stops.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-4">
                <h3 className="text-xs font-semibold text-slate-900">Today&apos;s Field Route Stops</h3>
                <div className="mt-3 space-y-3">
                  {stops.map((stop, idx) => (
                    <div
                      key={stop.id}
                      className="flex flex-wrap items-start justify-between gap-2 border-l-2 border-blue-500 pl-3 text-xs"
                    >
                      <div>
                        <p className="font-medium text-slate-900">
                          {idx + 1}. {VISIT_TYPE_LABELS[stop.visit_type] || stop.visit_type}:{' '}
                          {stop.destination_name}
                        </p>
                        {(stop.customer_name || stop.customer_phone) && (
                          <p className="mt-0.5 text-slate-700">
                            Contact: <span className="font-medium">{stop.customer_name || '—'}</span>
                            {stop.customer_phone ? ` · ${stop.customer_phone}` : ''}
                          </p>
                        )}
                        {stop.customer_address && (
                          <p className="text-[11px] text-slate-500">{stop.customer_address}</p>
                        )}
                        {stop.purpose && <p className="text-[11px] text-slate-500">{stop.purpose}</p>}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] tabular-nums text-slate-500">
                        <span>{formatTime(stop.recorded_at)}</span>
                        <a
                          href={`https://www.google.com/maps?q=${stop.latitude},${stop.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
                        >
                          <span>Map</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Admin / Manager Team Snapshot */}
      {isPrivileged && liveTeam && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200/90 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-xs font-medium text-slate-500">In Field Now</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-blue-700">
                {liveTeam.summary.inField}
              </p>
              <p className="mt-1 text-xs text-slate-500">Live field assignments</p>
            </div>
            <div className="rounded-lg border border-slate-200/90 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-xs font-medium text-slate-500">In Office Now</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-emerald-700">
                {liveTeam.summary.inOffice}
              </p>
              <p className="mt-1 text-xs text-slate-500">Checked in at HQ</p>
            </div>
            <div className="rounded-lg border border-slate-200/90 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-xs font-medium text-slate-500">Work Ended</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                {liveTeam.summary.completed}
              </p>
              <p className="mt-1 text-xs text-slate-500">Clocked out today</p>
            </div>
            <div className="rounded-lg border border-slate-200/90 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <p className="text-xs font-medium text-slate-500">Not Started</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-500">
                {liveTeam.summary.notStarted}
              </p>
              <p className="mt-1 text-xs text-slate-500">Out of {liveTeam.summary.totalActive} staff</p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Team Location &amp; Duty Today</h2>
                <p className="text-xs text-slate-500">
                  Real-time view of office presence, field locations, and customer contacts
                </p>
              </div>
              <Link
                to="/live-map"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>Open Live Map</span>
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="px-5 py-2.5 font-medium">Staff</th>
                    <th className="px-5 py-2.5 font-medium">Duty State</th>
                    <th className="px-5 py-2.5 font-medium">Customer Location &amp; Address</th>
                    <th className="px-5 py-2.5 font-medium">Contact Person</th>
                    <th className="px-5 py-2.5 font-medium">Clock In</th>
                    <th className="px-5 py-2.5 font-medium text-right">Track</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {liveTeam.staff.map((person) => (
                    <tr key={person.user_id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{person.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {person.job_title} · {person.department}
                        </p>
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge value={person.dutyState} />
                      </td>
                      <td className="max-w-xs px-5 py-3 text-slate-700">
                        <p className="truncate font-medium">{person.currentPlace || '—'}</p>
                        {person.currentCustomerAddress && (
                          <p className="truncate text-[11px] text-slate-400">
                            {person.currentCustomerAddress}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3 text-slate-700">
                        {person.currentCustomerName ? (
                          <div>
                            <p className="font-medium text-slate-900">{person.currentCustomerName}</p>
                            {person.currentCustomerPhone && (
                              <p className="tabular-nums text-[11px] text-slate-500">
                                {person.currentCustomerPhone}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 tabular-nums text-slate-700">
                        {formatTime(person.check_in_at)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {person.currentLat ? (
                          <Link
                            to={`/live-map?user=${person.user_id}`}
                            className="text-xs font-medium text-blue-600 hover:text-blue-700"
                          >
                            View route
                          </Link>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Update Field Location Modal */}
      <Modal
        open={visitModalOpen}
        onClose={() => setVisitModalOpen(false)}
        title="Log Field Visit / Customer Location"
        description="Enter the person name, contact number, address, and location where you are going."
      >
        <form onSubmit={handleLogFieldVisit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">Visit Status</label>
            <select
              value={visitForm.visitType}
              onChange={(e) => setVisitForm({ ...visitForm, visitType: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="heading_to">Heading to customer location</option>
              <option value="arrived">Arrived at customer site</option>
              <option value="completed">Completed visit</option>
              <option value="checkpoint">General checkpoint</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Contact Person Name
              </label>
              <input
                type="text"
                required
                value={visitForm.customerName}
                onChange={(e) => setVisitForm({ ...visitForm, customerName: e.target.value })}
                placeholder="e.g. Rajesh Malhotra"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Contact Number
              </label>
              <input
                type="tel"
                required
                value={visitForm.customerPhone}
                onChange={(e) => setVisitForm({ ...visitForm, customerPhone: e.target.value })}
                placeholder="e.g. +91 98102 44120"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Customer Location (Where to go)
            </label>
            <input
              type="text"
              required
              value={visitForm.destinationName}
              onChange={(e) => setVisitForm({ ...visitForm, destinationName: e.target.value })}
              placeholder="e.g. Noida Sector 62 — Stellar IT Park"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Full Visit Address
            </label>
            <input
              type="text"
              required
              value={visitForm.customerAddress}
              onChange={(e) => setVisitForm({ ...visitForm, customerAddress: e.target.value })}
              placeholder="e.g. Plot C-24, Stellar IT Park, Sector 62, Noida"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Purpose / Notes</label>
            <input
              type="text"
              value={visitForm.purpose}
              onChange={(e) => setVisitForm({ ...visitForm, purpose: e.target.value })}
              placeholder="e.g. Hardware maintenance, client onboarding"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">GPS Coordinates</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={locating}
                  onClick={() =>
                    captureBrowserGps((g) =>
                      setVisitForm((prev) => ({ ...prev, lat: String(g.lat), lng: String(g.lng) }))
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Crosshair className="h-3 w-3" />
                  <span>{locating ? 'Locating...' : 'Capture GPS'}</span>
                </button>
                <select
                  value=""
                  onChange={(e) => {
                    const p = PRESET_LOCATIONS.find((x) => x.label === e.target.value);
                    if (p) {
                      setVisitForm((prev) => ({
                        ...prev,
                        destinationName: prev.destinationName || p.label,
                        customerAddress: prev.customerAddress || p.address,
                        lat: String(p.lat),
                        lng: String(p.lng),
                      }));
                    }
                  }}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600"
                >
                  <option value="">Demo preset...</option>
                  {PRESET_LOCATIONS.map((p) => (
                    <option key={p.label} value={p.label}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="any"
                required
                value={visitForm.lat}
                onChange={(e) => setVisitForm({ ...visitForm, lat: e.target.value })}
                placeholder="Latitude"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900"
              />
              <input
                type="number"
                step="any"
                required
                value={visitForm.lng}
                onChange={(e) => setVisitForm({ ...visitForm, lng: e.target.value })}
                placeholder="Longitude"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setVisitModalOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{submitting ? 'Saving...' : 'Save location update'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Clock Out Modal */}
      <Modal
        open={clockOutOpen}
        onClose={() => setClockOutOpen(false)}
        title={logoutAfterClockOut ? 'End Work & Sign Out' : 'Clock Out (End Workday)'}
        description={
          logoutAfterClockOut
            ? 'Records your shift end time and logs you out of TrackDesk.'
            : 'Records your shift end time and total hours worked today.'
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmClockOut} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              End-of-day summary (optional)
            </label>
            <textarea
              rows={3}
              value={workOutNote}
              onChange={(e) => setWorkOutNote(e.target.value)}
              placeholder="Completed site visits, handed over report, etc."
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
            <span className="tabular-nums text-slate-600">
              {coords ? `GPS: ${coords.lat}, ${coords.lng}` : 'No checkout GPS attached'}
            </span>
            <button
              type="button"
              disabled={locating}
              onClick={() =>
                captureBrowserGps((g) => setCoords({ lat: g.lat, lng: g.lng, label: 'Checkout GPS' }))
              }
              className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>{locating ? 'Locating...' : 'Attach GPS'}</span>
            </button>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setClockOutOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting
                ? 'Ending shift...'
                : logoutAfterClockOut
                  ? 'Clock out & logout'
                  : 'Confirm clock out'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
