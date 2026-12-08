import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  Flag,
  LogIn,
  LogOut,
  Map,
  MapPin,
  Navigation,
  Phone,
  Play,
  Plus,
  RefreshCw,
  Route,
  Milestone,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import {
  VISIT_TYPE_LABELS,
  formatDuration,
  formatTime,
  getGreeting,
  formatReadableDate,
  formatDateInput,
  addDaysInput,
} from '../lib/format';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import AttendanceMapModal from '../components/AttendanceMapModal';
import CameraCapture from '../components/CameraCapture';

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
  const [checkInPhoto, setCheckInPhoto] = useState(null);
  // Admin-only hidden manual location override (toggle with Alt+L)
  const [customGpsMode, setCustomGpsMode] = useState(false);
  const [customLat, setCustomLat] = useState('');
  const [customLng, setCustomLng] = useState('');
  const [placeQuery, setPlaceQuery] = useState('');
  const [searchingPlace, setSearchingPlace] = useState(false);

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
  const [clockOutPhoto, setClockOutPhoto] = useState(null);

  // End task modal & state
  const [endTaskModalOpen, setEndTaskModalOpen] = useState(false);
  const [endTaskRemarks, setEndTaskRemarks] = useState('');
  const [endTaskPhoto, setEndTaskPhoto] = useState(null);

  // Locate & Start next task modal & state
  const [nextTaskModalOpen, setNextTaskModalOpen] = useState(false);
  const [nextTaskPhoto, setNextTaskPhoto] = useState(null);
  const [nextTaskForm, setNextTaskForm] = useState({
    destinationName: '',
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    purpose: '',
    visitType: 'heading_to',
    lat: '',
    lng: '',
    resolvedAddress: '',
  });

  // Start Work modal state (1st work / shift start)
  const [startWorkModalOpen, setStartWorkModalOpen] = useState(false);
  const [startWorkForm, setStartWorkForm] = useState({
    workMode: 'office',
    destinationName: '',
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    purpose: '',
    lat: '',
    lng: '',
    resolvedAddress: '',
  });

  // Map route modal state
  const [mapModalOpen, setMapModalOpen] = useState(false);

  // Daily attendance history & day detail modal state
  const [recentLogs, setRecentLogs] = useState([]);
  const [selectedDetailRecord, setSelectedDetailRecord] = useState(null);
  const [loadingDetailId, setLoadingDetailId] = useState(null);

  // Leave / Half-Day request state
  const [myLeaves, setMyLeaves] = useState([]);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    leaveDate: formatDateInput(),
    leaveType: 'full_day',
    reason: '',
  });

  const loadAll = useCallback(async () => {
    try {
      const todayRes = await apiFetch('/attendance/today');
      setTodayData(todayRes);

      try {
        const histRes = await apiFetch(`/attendance?startDate=${addDaysInput(formatDateInput(), -14)}&endDate=${formatDateInput()}`);
        setRecentLogs(histRes.logs || []);
      } catch (_) {}

      try {
        const leaveRes = await apiFetch('/leaves');
        setMyLeaves(leaveRes.leaves || []);
      } catch (_) {}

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

  const handleOpenDayDetail = async (row) => {
    setLoadingDetailId(row.id);
    try {
      const res = await apiFetch(`/attendance/${row.id}/detail`);
      setSelectedDetailRecord({
        ...row,
        ...res.log,
        stops: res.stops || [],
        totalDistanceKm: res.totalDistanceKm ?? row.distance_km ?? 0,
        travelAllowance: res.travelAllowance ?? row.travel_allowance ?? 0,
        fuelRatePerKm: res.fuelRatePerKm ?? row.fuel_rate_per_km ?? 6,
        timeline: res.timeline || [],
        officeSessions: res.officeSessions || [],
      });
    } catch (_) {
      setSelectedDetailRecord(row);
    } finally {
      setLoadingDetailId(null);
    }
  };

  const handleSubmitLeave = async (e) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      await apiFetch('/leaves', {
        method: 'POST',
        body: JSON.stringify(leaveForm),
      });
      setLeaveModalOpen(false);
      setLeaveForm({ leaveDate: formatDateInput(), leaveType: 'full_day', reason: '' });
      setFeedback({ type: 'success', text: 'Leave / Half-Day request submitted for Admin approval.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSearchPlace = async () => {
    const q = placeQuery.trim();
    if (!q) return;
    setSearchingPlace(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`
      );
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const hit = data[0];
        const lat = Number(Number(hit.lat).toFixed(6));
        const lng = Number(Number(hit.lon).toFixed(6));
        setCustomLat(String(lat));
        setCustomLng(String(lng));
        setCoords({ lat, lng, label: hit.display_name || q });
        setOfficeWork(hit.display_name?.split(',')[0] || q);
        setFeedback({ type: 'success', text: `Location set: ${hit.display_name}` });
      } else {
        setFeedback({ type: 'error', text: 'Place not found. Try a broader city or area name.' });
      }
    } catch (_) {
      setFeedback({ type: 'error', text: 'Could not search place right now.' });
    } finally {
      setSearchingPlace(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    let buffer = '';
    let lastTs = 0;
    const onKeyDown = (e) => {
      if ((e.altKey || (e.ctrlKey && e.shiftKey)) && e.key?.toLowerCase() === 'l') {
        e.preventDefault();
        setCustomGpsMode((prev) => !prev);
        return;
      }
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return;
      }
      if (!e.key || e.key.length !== 1) return;
      const nowTs = Date.now();
      if (nowTs - lastTs > 1500) buffer = '';
      lastTs = nowTs;
      buffer = (buffer + e.key.toLowerCase()).slice(-5);
      if (buffer === 'gploc') {
        buffer = '';
        setCustomGpsMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (feedback) {
      const timer = setTimeout(() => setFeedback(null), 8000);
      return () => clearTimeout(timer);
    }
  }, [feedback]);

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

  const handleOpenStartWork = async () => {
    setFeedback(null);

    const openWithCoords = async (lat, lng) => {
      let resolved = '';
      try {
        const geoRes = await apiFetch(`/attendance/reverse-geocode?lat=${lat}&lng=${lng}`);
        resolved = geoRes.address || '';
      } catch (_) {}

      setCoords({ lat, lng, label: resolved || `${lat}, ${lng}` });
      setStartWorkForm({
        workMode,
        destinationName: resolved ? resolved.split(',')[0].trim() : '',
        customerName: '',
        customerPhone: '',
        customerAddress: resolved || '',
        purpose: '',
        lat: String(lat),
        lng: String(lng),
        resolvedAddress: resolved,
      });
      setCheckInPhoto(null);
      setStartWorkModalOpen(true);
    };

    if (
      customGpsMode &&
      Number.isFinite(Number(customLat)) &&
      Number.isFinite(Number(customLng)) &&
      customLat !== '' &&
      customLng !== ''
    ) {
      setLocating(true);
      await openWithCoords(Number(Number(customLat).toFixed(6)), Number(Number(customLng).toFixed(6)));
      setLocating(false);
      return;
    }

    captureBrowserGps(async (g) => {
      await openWithCoords(g.lat, g.lng);
    });
  };

  const handleConfirmStartWork = async (e) => {
    e.preventDefault();
    setFeedback(null);

    const latNum = Number(startWorkForm.lat);
    const lngNum = Number(startWorkForm.lng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum) || !startWorkForm.lat || !startWorkForm.lng) {
      setFeedback({ type: 'error', text: 'Location is strictly mandatory to Start Work.' });
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          workMode,
          plannedDestination:
            startWorkForm.destinationName.trim() || startWorkForm.resolvedAddress || undefined,
          customerName: startWorkForm.customerName.trim() || undefined,
          customerPhone: startWorkForm.customerPhone.trim() || undefined,
          customerAddress:
            startWorkForm.customerAddress.trim() || startWorkForm.resolvedAddress || undefined,
          latitude: latNum,
          longitude: lngNum,
          address: startWorkForm.resolvedAddress || startWorkForm.customerAddress.trim() || undefined,
          photo: checkInPhoto,
        }),
      });
      setStartWorkModalOpen(false);
      setCheckInPhoto(null);
      setOfficeWork('');
      setFeedback({ type: 'success', text: 'Work started with live GPS! Timer is now running.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClockIn = async (e) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    let activeCoords = null;
    if (customGpsMode && Number.isFinite(Number(customLat)) && Number.isFinite(Number(customLng)) && customLat !== '' && customLng !== '') {
      activeCoords = {
        lat: Number(Number(customLat).toFixed(6)),
        lng: Number(Number(customLng).toFixed(6)),
      };
    } else {
      setFeedback({ type: 'info', text: 'Detecting live GPS location...' });

      try {
        const captured = await new Promise((resolve, reject) => {
          if (!navigator.geolocation) return reject(new Error('Location/GPS is not supported by your browser.'));
          navigator.geolocation.getCurrentPosition(
            (pos) =>
              resolve({
                lat: Number(pos.coords.latitude.toFixed(6)),
                lng: Number(pos.coords.longitude.toFixed(6)),
              }),
            (err) => {
              let msg = 'Failed to capture GPS location.';
              if (err.code === err.PERMISSION_DENIED) {
                msg = 'Location permission denied. Please allow location access to Punch In.';
              } else if (err.code === err.POSITION_UNAVAILABLE) {
                msg = 'Device GPS is turned OFF. Please turn ON location services to Punch In.';
              } else if (err.code === err.TIMEOUT) {
                msg = 'Location request timed out. Please try again.';
              }
              reject(new Error(msg));
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
          );
        });
        activeCoords = captured;
        setCoords(captured);
      } catch (gpsErr) {
        setFeedback({ type: 'error', text: `Location Required: ${gpsErr.message}` });
        setSubmitting(false);
        return;
      }
    }

    if (!activeCoords?.lat || !activeCoords?.lng) {
      setFeedback({ type: 'error', text: 'Location is strictly mandatory to Punch In.' });
      setSubmitting(false);
      return;
    }

    try {
      await apiFetch('/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          workMode,
          plannedDestination: officeWork.trim() || undefined,
          latitude: activeCoords.lat,
          longitude: activeCoords.lng,
          photo: checkInPhoto,
        }),
      });
      setCheckInPhoto(null);
      setOfficeWork('');
      setFeedback({ type: 'success', text: 'Punched in with live GPS! Your shift has started.' });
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
    setClockOutPhoto(null);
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
          photo: clockOutPhoto,
        }),
      });
      setClockOutOpen(false);
      setClockOutPhoto(null);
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

  // Active task & timeline determination
  const activeStops = stops.filter((s) => s.visit_type !== 'shift_end');
  const latestStop = activeStops.length > 0 ? activeStops[activeStops.length - 1] : null;
  // A task is actively in progress if shift is active and latest stop is not 'completed'
  const isTaskInProgress = Boolean(
    todayLog &&
    !todayLog.check_out_at &&
    (!latestStop || latestStop.visit_type !== 'completed')
  );

  const currentDest =
    latestStop?.destination_name ||
    todayLog?.planned_destination ||
    todayLog?.check_in_address ||
    'Assigned Site';

  const currentCustName = latestStop?.customer_name || todayLog?.customer_name || '';
  const currentCustPhone = latestStop?.customer_phone || todayLog?.customer_phone || '';
  const currentCustAddress =
    latestStop?.customer_address ||
    todayLog?.customer_address ||
    todayLog?.check_in_address ||
    '';

  const currentLat = latestStop?.latitude ?? todayLog?.check_in_lat ?? null;
  const currentLng = latestStop?.longitude ?? todayLog?.check_in_lng ?? null;
  const currentTaskStartTime = latestStop?.recorded_at || todayLog?.check_in_at;

  // Calculate Start -> End & Duration for each completed work session
  const completedWorkSessions = [];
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
        const sessionObj = {
          index: sessionIndex,
          stopId: stop.id,
          label: stop.destination_name || sessionLabel,
          startTime: sessionStart,
          endTime: stop.recorded_at,
          durationMinutes,
        };
        completedWorkSessions.push(sessionObj);
        completedSessionByStopId[stop.id] = sessionObj;
        sessionIndex += 1;
        sessionStart = stop.recorded_at;
      }
    }
  }
  const latestCompletedSession =
    completedWorkSessions.length > 0
      ? completedWorkSessions[completedWorkSessions.length - 1]
      : null;

  const handleOpenEndTask = () => {
    setEndTaskRemarks('');
    setEndTaskPhoto(null);
    setEndTaskModalOpen(true);
  };

  const handleConfirmEndTask = async (e) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    let activeCoords = { lat: currentLat, lng: currentLng };

    // Attempt high accuracy GPS capture for task completion
    if (navigator.geolocation) {
      try {
        const livePos = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (pos) =>
              resolve({
                lat: Number(pos.coords.latitude.toFixed(6)),
                lng: Number(pos.coords.longitude.toFixed(6)),
              }),
            (err) => reject(err),
            { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
          );
        });
        activeCoords = livePos;
      } catch (_) {
        // Fallback to current location coordinates
      }
    }

    try {
      await apiFetch('/locations/visit', {
        method: 'POST',
        body: JSON.stringify({
          visitType: 'completed',
          destinationName: currentDest,
          customerName: currentCustName,
          customerPhone: currentCustPhone,
          customerAddress: currentCustAddress,
          purpose: endTaskRemarks.trim() || 'Work completed at this location',
          latitude: activeCoords?.lat || currentLat || 28.6315,
          longitude: activeCoords?.lng || currentLng || 77.2167,
          photo: endTaskPhoto,
        }),
      });
      setEndTaskModalOpen(false);
      setEndTaskPhoto(null);
      setFeedback({
        type: 'success',
        text: `Task at "${currentDest}" marked as completed. You can now locate and start your next task.`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenNextTask = async () => {
    setFeedback(null);

    const openWithCoords = async (lat, lng) => {
      let resolved = '';
      try {
        const geoRes = await apiFetch(`/attendance/reverse-geocode?lat=${lat}&lng=${lng}`);
        resolved = geoRes.address || '';
      } catch (_) {}

      setNextTaskForm({
        destinationName: resolved ? resolved.split(',')[0].trim() : '',
        customerName: '',
        customerPhone: '',
        customerAddress: resolved || '',
        purpose: '',
        visitType: 'heading_to',
        lat: String(lat),
        lng: String(lng),
        resolvedAddress: resolved,
      });
      setNextTaskPhoto(null);
      setNextTaskModalOpen(true);
    };

    if (
      customGpsMode &&
      Number.isFinite(Number(customLat)) &&
      Number.isFinite(Number(customLng)) &&
      customLat !== '' &&
      customLng !== ''
    ) {
      setLocating(true);
      await openWithCoords(Number(Number(customLat).toFixed(6)), Number(Number(customLng).toFixed(6)));
      setLocating(false);
      return;
    }

    setLocating(true);
    captureBrowserGps(async (g) => {
      await openWithCoords(g.lat, g.lng);
    });
  };

  const handleConfirmNextTask = async (e) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    try {
      await apiFetch('/locations/visit', {
        method: 'POST',
        body: JSON.stringify({
          visitType: nextTaskForm.visitType,
          destinationName: nextTaskForm.destinationName,
          customerName: nextTaskForm.customerName,
          customerPhone: nextTaskForm.customerPhone,
          customerAddress: nextTaskForm.customerAddress,
          purpose: nextTaskForm.purpose.trim() || 'Started next task/office visit',
          latitude: Number(nextTaskForm.lat),
          longitude: Number(nextTaskForm.lng),
          photo: nextTaskPhoto,
        }),
      });
      setNextTaskModalOpen(false);
      setNextTaskPhoto(null);
      setFeedback({
        type: 'success',
        text: `Next task for "${nextTaskForm.destinationName}" started successfully.`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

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
        <div className="flex items-center gap-3">
          <div
            className="text-left sm:text-right select-none"
            onClick={(e) => {
              if (e.detail >= 3) setCustomGpsMode((prev) => !prev);
            }}
          >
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
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      {customGpsMode && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 space-y-2.5 text-xs shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-amber-900">
              Manual Location Override (Active for Punch In / Check-out)
            </span>
            <div className="flex items-center gap-2">
              <select
                value=""
                onChange={(e) => {
                  const p = PRESET_LOCATIONS.find((x) => x.label === e.target.value);
                  if (p) {
                    setCustomLat(String(p.lat));
                    setCustomLng(String(p.lng));
                    setCoords({ lat: p.lat, lng: p.lng, label: p.label });
                    setOfficeWork(p.label);
                  }
                }}
                className="rounded-md border border-amber-300 bg-white px-2 py-1 text-[11px] text-slate-700"
              >
                <option value="">Quick preset...</option>
                {PRESET_LOCATIONS.map((p) => (
                  <option key={p.label} value={p.label}>{p.label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setCustomGpsMode(false)}
                className="rounded px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
              >
                ✕ Hide
              </button>
            </div>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={placeQuery}
              onChange={(e) => setPlaceQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSearchPlace();
                }
              }}
              placeholder="Type any place or address (e.g. Sector 62 Noida, Connaught Place)"
              className="flex-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              disabled={searchingPlace}
              onClick={handleSearchPlace}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {searchingPlace ? 'Finding...' : 'Find'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="any"
              value={customLat}
              onChange={(e) => {
                setCustomLat(e.target.value);
                if (e.target.value && customLng) {
                  setCoords({ lat: Number(e.target.value), lng: Number(customLng), label: 'Manual GPS' });
                }
              }}
              placeholder="Custom Latitude (e.g. 28.6315)"
              className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
            />
            <input
              type="number"
              step="any"
              value={customLng}
              onChange={(e) => {
                setCustomLng(e.target.value);
                if (customLat && e.target.value) {
                  setCoords({ lat: Number(customLat), lng: Number(e.target.value), label: 'Manual GPS' });
                }
              }}
              placeholder="Custom Longitude (e.g. 77.2167)"
              className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
            />
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs font-medium transition ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="ml-3 rounded p-0.5 text-slate-400 hover:bg-slate-200/50 hover:text-slate-700 font-bold"
          >
            ✕
          </button>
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
              {isTaskInProgress ? (
                <button
                  type="button"
                  onClick={handleOpenEndTask}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-amber-600 focus:outline-none"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>End Work</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={locating}
                  onClick={handleOpenNextTask}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60 focus:outline-none"
                >
                  <MapPin className="h-4 w-4" />
                  <span>{locating ? 'Locating...' : 'Start 2nd Work'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => openClockOut(user?.role !== 'admin')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5 text-slate-500" />
                <span>End Shift</span>
              </button>
            </div>
          )}
        </div>

        {/* Simple Start Work Trigger -> Opens Auto-GPS Form */}
        {!todayLog && (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <p className="text-base font-bold text-slate-900">Ready to start today&apos;s work?</p>
                  <p className="text-xs text-slate-600">
                    Select <strong>Office</strong> or <strong>Field</strong> below and click <strong>Work Start</strong> — your live GPS location &amp; address will be auto-fetched.
                  </p>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
                    <button
                      type="button"
                      onClick={() => setWorkMode('office')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                        workMode === 'office'
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      <span>Office Work</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkMode('field')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                        workMode === 'field'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      <span>Field Work</span>
                    </button>
                  </div>
                  {coords && (
                    <p className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                      <MapPin className="h-3.5 w-3.5" />
                      <span>GPS Ready: {coords.label || `${coords.lat}, ${coords.lng}`}</span>
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={locating || submitting}
                  onClick={handleOpenStartWork}
                  className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-60"
                >
                  <Play className="h-4 w-4" />
                  <span>{locating ? 'Fetching Location...' : 'Work Start'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active or Completed Shift Details */}
        {todayLog && (
          <div className="mt-5 space-y-4">
            {/* Active Task / Completed Task Action Banner */}
            {!todayLog.check_out_at && (
              isTaskInProgress ? (
                <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-4 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm">
                        <Building2 className="h-6 w-6" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 ring-1 ring-inset ring-amber-500/20">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-600 animate-pulse" />
                            Office Work in Progress ({stops.filter(s => s.visit_type === 'completed').length === 0 ? '1st Office' : `Office ${stops.filter(s => s.visit_type === 'completed').length + 1}`})
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            Since {formatTime(currentTaskStartTime)}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-bold text-slate-900">
                          {currentDest}
                        </p>
                        {currentCustName && (
                          <p className="mt-0.5 text-xs text-slate-700">
                            Contact Person: <span className="font-semibold">{currentCustName}</span>
                            {currentCustPhone && (
                              <a
                                href={`tel:${currentCustPhone}`}
                                className="ml-1.5 inline-flex items-center gap-0.5 font-medium text-blue-600 hover:underline"
                              >
                                <Phone className="h-3 w-3" />
                                <span>{currentCustPhone}</span>
                              </a>
                            )}
                          </p>
                        )}
                        {currentCustAddress && (
                          <p className="mt-0.5 text-[11px] text-slate-500">{currentCustAddress}</p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleOpenEndTask}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-xs font-bold text-white shadow hover:bg-amber-600 transition active:scale-[0.99]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>End Work</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-4 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-sm">
                        <CheckCircle2 className="h-6 w-6" />
                      </div>
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
                          ✓ Work Completed
                        </span>
                        <p className="mt-1 text-xs font-bold text-slate-900">
                          {latestCompletedSession
                            ? `Work #${latestCompletedSession.index} ended at ${latestCompletedSession.label}`
                            : `Work ended at ${currentDest}`}
                        </p>
                        {latestCompletedSession && (
                          <p className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 tabular-nums">
                            <Clock className="h-3.5 w-3.5 text-emerald-600" />
                            <span>
                              {formatTime(latestCompletedSession.startTime)} → {formatTime(latestCompletedSession.endTime)}
                            </span>
                            <span className="text-emerald-600">·</span>
                            <span>Time Spent: {formatDuration(latestCompletedSession.durationMinutes)}</span>
                          </p>
                        )}
                        <p className="mt-1 text-[11px] text-slate-600">
                          Click <strong>Start 2nd Work</strong> to auto-fetch your current GPS and start your next work session.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={locating}
                        onClick={handleOpenNextTask}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-xs font-bold text-white shadow hover:bg-blue-700 transition disabled:opacity-60 active:scale-[0.99]"
                      >
                        <Play className="h-4 w-4" />
                        <span>{locating ? 'Fetching Location...' : 'Start 2nd Work'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openClockOut(user?.role !== 'admin')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 transition"
                      >
                        <LogOut className="h-4 w-4 text-slate-500" />
                        <span>End Shift</span>
                      </button>
                    </div>
                  </div>
                </div>
              )
            )}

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

            {/* Vertical Visual Timeline Component */}
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Clock className="h-4 w-4 text-slate-500" />
                    <span>Today&apos;s Work &amp; Field Journey Timeline</span>
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Live chronological timeline of your shifts, site assignments, task checkpoints, and completions.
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
                {/* Timeline vertical connector */}
                <div className="absolute bottom-3 left-3 top-3 w-0.5 bg-slate-200" />

                <div className="space-y-6">
                  {/* Step 1: Shift Start Event */}
                  <div className="relative flex items-start gap-3">
                    <div className="absolute -left-7 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white ring-4 ring-white shadow-sm">
                      <Flag className="h-3 w-3" />
                    </div>
                    <div className="flex-1 rounded-lg border border-slate-100 bg-slate-50/60 p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            Shift Started
                          </span>
                          <span className="font-semibold text-slate-900">
                            {todayLog.work_mode === 'field' ? 'Field Duty Started' : 'Office Duty Started'}
                          </span>
                        </div>
                        <span className="font-medium tabular-nums text-slate-500">
                          {formatTime(todayLog.check_in_at)}
                        </span>
                      </div>
                      <p className="mt-1.5 font-medium text-slate-800">
                        {todayLog.planned_destination || todayLog.check_in_address || settings?.office_name}
                      </p>
                      {todayLog.check_in_address && todayLog.check_in_address !== todayLog.planned_destination && (
                        <p className="mt-0.5 text-[11px] text-slate-500">{todayLog.check_in_address}</p>
                      )}
                      {(todayLog.customer_name || todayLog.customer_phone) && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-slate-700">
                          <span>Contact: <strong>{todayLog.customer_name || '—'}</strong></span>
                          {todayLog.customer_phone && (
                            <a
                              href={`tel:${todayLog.customer_phone}`}
                              className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
                            >
                              <Phone className="h-3 w-3" />
                              <span>{todayLog.customer_phone}</span>
                            </a>
                          )}
                        </div>
                      )}
                      {todayLog.check_in_lat && todayLog.check_in_lng && (
                        <div className="mt-2 flex items-center gap-2">
                          <a
                            href={`https://www.google.com/maps?q=${todayLog.check_in_lat},${todayLog.check_in_lng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline"
                          >
                            <span>GPS: {todayLog.check_in_lat}, {todayLog.check_in_lng}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Step 2..N: Field Stops */}
                  {stops.map((stop, idx) => {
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
                                    ? 'bg-emerald-100 text-emerald-800 ring-1 ring-inset ring-emerald-600/20'
                                    : isHeading
                                    ? 'bg-blue-100 text-blue-800 ring-1 ring-inset ring-blue-600/20'
                                    : isArrived
                                    ? 'bg-indigo-100 text-indigo-800 ring-1 ring-inset ring-indigo-600/20'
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
                                  {formatTime(completedSessionByStopId[stop.id].startTime)} → {formatTime(completedSessionByStopId[stop.id].endTime)} · {formatDuration(completedSessionByStopId[stop.id].durationMinutes)}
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

                          {(stop.customer_name || stop.customer_phone) && (
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 text-slate-700">
                              <span>Contact: <strong className="font-medium">{stop.customer_name || '—'}</strong></span>
                              {stop.customer_phone && (
                                <a
                                  href={`tel:${stop.customer_phone}`}
                                  className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
                                >
                                  <Phone className="h-3 w-3" />
                                  <span>{stop.customer_phone}</span>
                                </a>
                              )}
                            </div>
                          )}

                          {stop.customer_address && (
                            <p className="mt-0.5 text-[11px] text-slate-500">{stop.customer_address}</p>
                          )}

                          {stop.purpose && (
                            <p className="mt-1 text-[11px] text-slate-600 italic">
                              Remarks: {stop.purpose}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Step Active: Live Task In Progress indicator (if shift active and task running) */}
                  {!todayLog.check_out_at && isTaskInProgress && (
                    <div className="relative flex items-start gap-3">
                      <div className="absolute -left-7 flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white ring-4 ring-blue-100 shadow-sm animate-pulse">
                        <Navigation className="h-3 w-3" />
                      </div>
                      <div className="flex-1 rounded-lg border border-dashed border-blue-300 bg-blue-50/30 p-3.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-semibold text-blue-900">
                            <span className="h-2 w-2 rounded-full bg-blue-600 animate-ping" />
                            Currently Working Here
                          </span>
                          <span className="text-[11px] font-medium text-blue-600">In Progress</span>
                        </div>
                        <p className="mt-1 font-medium text-slate-800">{currentDest}</p>
                        {currentCustAddress && <p className="mt-0.5 text-[11px] text-slate-500">{currentCustAddress}</p>}
                      </div>
                    </div>
                  )}

                  {/* Step Final: Shift Ended Event (if clocked out) */}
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
                        {todayLog.check_out_address && (
                          <p className="mt-0.5 text-[11px] text-slate-500">{todayLog.check_out_address}</p>
                        )}
                        {todayLog.work_out_note && (
                          <p className="mt-1 text-[11px] italic text-slate-600">
                            Summary: {todayLog.work_out_note}
                          </p>
                        )}
                        {todayLog.check_out_lat && todayLog.check_out_lng && (
                          <div className="mt-2 flex items-center gap-2">
                            <a
                              href={`https://www.google.com/maps?q=${todayLog.check_out_lat},${todayLog.check_out_lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline"
                            >
                              <span>GPS: {todayLog.check_out_lat}, {todayLog.check_out_lng}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Daily Attendance History & Travel KM */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Calendar className="h-4 w-4 text-indigo-600" />
              <span>Daily Attendance History &amp; Travel KM</span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Daily status for past 14 days. Click on any <span className="font-semibold text-emerald-700">Present</span> badge to view that day&apos;s full working hours, KM distance &amp; journey route!
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setLeaveModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Apply Leave / Half-Day</span>
            </button>
            <Link
              to="/attendance"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
            >
              <span>Full Report &amp; Filters</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Work Mode</th>
                <th className="px-4 py-3 font-medium">Daily Status</th>
                <th className="px-4 py-3 font-medium">Working Hours</th>
                <th className="px-4 py-3 font-medium">Total Distance (KM)</th>
                <th className="px-4 py-3 font-medium">Office Stops</th>
                <th className="px-4 py-3 font-medium text-right">Day Timeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No past attendance records found for this period.
                  </td>
                </tr>
              ) : (
                recentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 transition">
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                      {formatReadableDate(log.work_date)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        log.work_mode === 'field' ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-700'
                      }`}>
                        {log.work_mode === 'field' ? 'Field Work' : 'Office Mode'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleOpenDayDetail(log)}
                        title="Click to view full working hours, KM distance & journey timeline"
                        className="group inline-flex items-center gap-1 cursor-pointer transition hover:scale-105 focus:outline-none"
                      >
                        <StatusBadge value={log.status} />
                        <span className="text-[10px] text-slate-400 opacity-0 group-hover:opacity-100 transition">🔍 View</span>
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums font-medium text-slate-700">
                      {formatDuration(log.work_minutes)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums font-semibold text-slate-800">
                      {log.distance_km > 0 ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800 font-mono">
                            🚗 {log.distance_km} km
                          </span>
                          <span className="inline-flex items-center rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
                            ₹{log.travel_allowance ?? 0}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400 font-mono text-xs">0.0 km</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {(log.stops_count || 0) + (log.check_in_at ? 1 : 0)} office stop{((log.stops_count || 0) + (log.check_in_at ? 1 : 0)) === 1 ? '' : 's'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenDayDetail(log)}
                        disabled={loadingDetailId === log.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:border-indigo-400 hover:bg-indigo-50/50 transition shadow-2xs"
                      >
                        <MapPin className="h-3.5 w-3.5 text-indigo-600" />
                        <span>{loadingDetailId === log.id ? 'Loading...' : 'Timeline & Route'}</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {myLeaves.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="text-xs font-bold text-slate-800 mb-2.5">My Leave &amp; Half-Day Requests</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {myLeaves.slice(0, 6).map((lv) => (
                <div
                  key={lv.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">
                      {formatReadableDate(lv.leave_date)} ·{' '}
                      <span className="text-indigo-700">
                        {lv.leave_type === 'half_day' ? 'Half Day' : 'Full Day'}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600 truncate">{lv.reason}</p>
                    {lv.review_note && (
                      <p className="mt-0.5 text-[10px] text-slate-400 truncate">Note: {lv.review_note}</p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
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
              ))}
            </div>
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

          {/* <CameraCapture
            value={clockOutPhoto}
            onChange={setClockOutPhoto}
            label="End Shift Selfie / Site Photo Proof"
            defaultFacing="user"
          /> */}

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

      {/* End Task / Clock Out Office Modal */}
      <Modal
        open={endTaskModalOpen}
        onClose={() => setEndTaskModalOpen(false)}
        title="🚪 Clock Out of Office Work"
        description="Records your clock-out at this office location and updates your daily timeline."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmEndTask} className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
            <p className="font-semibold text-slate-900">{currentDest}</p>
            {currentCustName && (
              <p className="mt-0.5 text-slate-700">
                Contact: <span className="font-medium">{currentCustName}</span>
                {currentCustPhone && ` (${currentCustPhone})`}
              </p>
            )}
            {currentCustAddress && (
              <p className="mt-0.5 text-[11px] text-slate-500">{currentCustAddress}</p>
            )}
            <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Office clock-out time and live GPS coordinates will be recorded</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Work summary / Handover remarks (optional)
            </label>
            <textarea
              rows={3}
              value={endTaskRemarks}
              onChange={(e) => setEndTaskRemarks(e.target.value)}
              placeholder="e.g. 1st office work completed, hand-over done, moving to next location"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          {/* <CameraCapture
            value={endTaskPhoto}
            onChange={setEndTaskPhoto}
            label="Selfie / Office Photo Proof (Clock Out)"
            defaultFacing="user"
          /> */}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEndTaskModalOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-amber-600 disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{submitting ? 'Ending work...' : 'Confirm End Work'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Start Work Modal (1st Work / Auto-GPS) */}
      <Modal
        open={startWorkModalOpen}
        onClose={() => setStartWorkModalOpen(false)}
        title="📍 Start Work"
        description="Your live GPS location has been auto-fetched. Confirm details to start your work timer."
      >
        <form onSubmit={handleConfirmStartWork} className="space-y-3.5">
          <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-indigo-900">📍 Auto-Fetched Location</span>
              <button
                type="button"
                disabled={locating}
                onClick={() =>
                  captureBrowserGps(async (g) => {
                    let resolved = '';
                    try {
                      const geoRes = await apiFetch(`/attendance/reverse-geocode?lat=${g.lat}&lng=${g.lng}`);
                      resolved = geoRes.address || '';
                    } catch (_) {}
                    setStartWorkForm((prev) => ({
                      ...prev,
                      lat: String(g.lat),
                      lng: String(g.lng),
                      resolvedAddress: resolved || prev.resolvedAddress,
                      destinationName: prev.destinationName || (resolved ? resolved.split(',')[0].trim() : ''),
                      customerAddress: resolved || prev.customerAddress,
                    }));
                  })
                }
                className="inline-flex items-center gap-1 rounded border border-indigo-300 bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50"
              >
                <Crosshair className="h-3 w-3" />
                <span>{locating ? 'Locating...' : 'Refresh GPS'}</span>
              </button>
            </div>
            <p className="mt-1 text-indigo-800">
              {startWorkForm.resolvedAddress || 'GPS Coordinates captured'}
            </p>
            <p className="mt-0.5 text-[11px] text-indigo-600 tabular-nums">
              Coords: {startWorkForm.lat}, {startWorkForm.lng}
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Working Place / Office Name
            </label>
            <input
              type="text"
              required
              value={startWorkForm.destinationName}
              onChange={(e) => setStartWorkForm({ ...startWorkForm, destinationName: e.target.value })}
              placeholder="e.g. Sector 63 Office / Client Site"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Detected / Working Address
            </label>
            <input
              type="text"
              required
              value={startWorkForm.customerAddress}
              onChange={(e) => setStartWorkForm({ ...startWorkForm, customerAddress: e.target.value })}
              placeholder="Auto-fetched address"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Contact Person <span className="text-slate-400">(optional)</span>
              </label>
              <input
                type="text"
                value={startWorkForm.customerName}
                onChange={(e) => setStartWorkForm({ ...startWorkForm, customerName: e.target.value })}
                placeholder="e.g. Client / Manager Name"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Contact Phone <span className="text-slate-400">(optional)</span>
              </label>
              <input
                type="tel"
                value={startWorkForm.customerPhone}
                onChange={(e) => setStartWorkForm({ ...startWorkForm, customerPhone: e.target.value })}
                placeholder="e.g. +91 98..."
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          {/* <CameraCapture
            value={checkInPhoto}
            onChange={setCheckInPhoto}
            label="Selfie Proof (Optional)"
            defaultFacing="user"
          /> */}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setStartWorkModalOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-indigo-700 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{submitting ? 'Starting...' : 'Confirm & Start Work'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Locate & Start Next Task / 2nd Office Modal */}
      <Modal
        open={nextTaskModalOpen}
        onClose={() => setNextTaskModalOpen(false)}
        title="📍 Start 2nd Work"
        description="Your live GPS location was auto-fetched. Confirm details to start your 2nd work timer."
      >
        <form onSubmit={handleConfirmNextTask} className="space-y-3.5">
          {nextTaskForm.resolvedAddress && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs">
              <span className="font-semibold text-blue-900">📍 Live GPS Detected:</span>
              <p className="mt-0.5 text-blue-800">{nextTaskForm.resolvedAddress}</p>
              <p className="mt-0.5 text-[11px] text-blue-600">
                Coords: {nextTaskForm.lat}, {nextTaskForm.lng}
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">Visit Status</label>
            <select
              value={nextTaskForm.visitType}
              onChange={(e) => setNextTaskForm({ ...nextTaskForm, visitType: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="heading_to">Heading to 2nd Office / Client site</option>
              <option value="arrived">Arrived at 2nd Office / Client site</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Contact Person Name <span className="text-slate-400">(optional)</span>
              </label>
              <input
                type="text"
                value={nextTaskForm.customerName}
                onChange={(e) => setNextTaskForm({ ...nextTaskForm, customerName: e.target.value })}
                placeholder="e.g. Ramesh Gupta"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Contact Number <span className="text-slate-400">(optional)</span>
              </label>
              <input
                type="tel"
                value={nextTaskForm.customerPhone}
                onChange={(e) => setNextTaskForm({ ...nextTaskForm, customerPhone: e.target.value })}
                placeholder="e.g. +91 98102 33445"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              2nd Destination / Office Name (Where to go)
            </label>
            <input
              type="text"
              required
              value={nextTaskForm.destinationName}
              onChange={(e) => setNextTaskForm({ ...nextTaskForm, destinationName: e.target.value })}
              placeholder="e.g. Stellar IT Park — Sector 62, Noida"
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
              value={nextTaskForm.customerAddress}
              onChange={(e) => setNextTaskForm({ ...nextTaskForm, customerAddress: e.target.value })}
              placeholder="e.g. Plot C-24, Stellar IT Park, Sector 62, Noida"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Purpose / Task Description</label>
            <input
              type="text"
              value={nextTaskForm.purpose}
              onChange={(e) => setNextTaskForm({ ...nextTaskForm, purpose: e.target.value })}
              placeholder="e.g. Second client meeting, maintenance, inspection"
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
                      setNextTaskForm((prev) => ({ ...prev, lat: String(g.lat), lng: String(g.lng) }))
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Crosshair className="h-3 w-3" />
                  <span>{locating ? 'Locating...' : 'Refresh GPS'}</span>
                </button>
                <select
                  value=""
                  onChange={(e) => {
                    const p = PRESET_LOCATIONS.find((x) => x.label === e.target.value);
                    if (p) {
                      setNextTaskForm((prev) => ({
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
                value={nextTaskForm.lat}
                onChange={(e) => setNextTaskForm({ ...nextTaskForm, lat: e.target.value })}
                placeholder="Latitude"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900"
              />
              <input
                type="number"
                step="any"
                required
                value={nextTaskForm.lng}
                onChange={(e) => setNextTaskForm({ ...nextTaskForm, lng: e.target.value })}
                placeholder="Longitude"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900"
              />
            </div>
          </div>

          {/* <CameraCapture
            value={nextTaskPhoto}
            onChange={setNextTaskPhoto}
            label="Selfie / 2nd Office Site Photo Proof"
            defaultFacing="environment"
          /> */}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNextTaskModalOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{submitting ? 'Starting...' : 'Start 2nd Office Work'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Apply Leave / Half-Day Modal */}
      <Modal
        open={leaveModalOpen}
        onClose={() => setLeaveModalOpen(false)}
        title="Apply Leave / Half-Day"
        description="Submit a leave or half-day request for Admin approval."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmitLeave} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">Leave Date</label>
            <input
              type="date"
              required
              value={leaveForm.leaveDate}
              onChange={(e) => setLeaveForm({ ...leaveForm, leaveDate: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Leave Type</label>
            <select
              value={leaveForm.leaveType}
              onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="full_day">Full Day Leave (Absent)</option>
              <option value="half_day">Half Day</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Reason</label>
            <textarea
              rows={3}
              required
              value={leaveForm.reason}
              onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
              placeholder="e.g. Medical appointment, family work"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setLeaveModalOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Interactive Map & Day Detail Modal */}
      {(mapModalOpen || selectedDetailRecord) && (
        <AttendanceMapModal
          record={
            selectedDetailRecord || {
              ...todayLog,
              stops,
              user_name: user?.name,
              employee_code: user?.employee_code,
            }
          }
          onClose={() => {
            setMapModalOpen(false);
            setSelectedDetailRecord(null);
          }}
        />
      )}
    </div>
  );
}
