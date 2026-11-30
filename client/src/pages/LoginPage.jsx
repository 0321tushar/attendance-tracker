import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  AlertCircle, 
  ArrowRight, 
  CheckCircle2, 
  Crosshair, 
  Eye,
  EyeOff,
  Lock, 
  Mail, 
  MapPin, 
  Navigation, 
  ShieldAlert 
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import InstallAppButton from '../components/InstallAppButton';

const DEMO_ACCOUNTS = [
  { role: 'Admin (Gaurav)', name: 'Gaurav Pandey', email: 'pandeygaurav9801@gmail.com', tag: 'Full Admin' },
  { role: 'Field Staff', name: 'Rohan Kapoor', email: 'field@meridian.demo', tag: 'GPS Mandatory' },
  { role: 'Employee', name: 'Rohan Kapoor', email: 'employee@meridian.demo', tag: 'Field Visits' },
  { role: 'Office Staff', name: 'Ananya Verma', email: 'office@meridian.demo', tag: 'Office Staff' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [roleMode, setRoleMode] = useState('field'); // 'field' | 'admin'
  const [autoPunchIn, setAutoPunchIn] = useState(true);
  const [loginNote, setLoginNote] = useState('');

  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [gpsCoords, setGpsCoords] = useState(null);
  const [showHttpsWarning, setShowHttpsWarning] = useState(false);

  useEffect(() => {
    // Check if running on insecure HTTP origin on non-localhost
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const isHttps = window.location.protocol === 'https:';
    if (!isHttps && !isLocal) {
      setShowHttpsWarning(true);
    }
  }, []);

  /**
   * Acquire high-accuracy live GPS location from browser.
   * Uses watchPosition sampling to let hardware GPS lock on satellites for best accuracy.
   */
  const captureStrictGps = () => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('HTML5 Geolocation is not supported by your browser.'));
        return;
      }

      let bestPos = null;
      let watchId = null;

      const finish = () => {
        if (watchId !== null) {
          navigator.geolocation.clearWatch(watchId);
          watchId = null;
        }
        if (bestPos) {
          resolve(bestPos);
        } else {
          // Attempt immediate standard geolocation fallback (faster for laptops / Wi-Fi)
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              resolve({
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracy: Math.round(pos.coords.accuracy || 100),
              });
            },
            () => {
              reject(
                new Error(
                  'GPS location request timed out. Please ensure Location is ON in Windows/phone settings, or switch to the "Office / Admin" tab.'
                )
              );
            },
            { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 }
          );
        }
      };

      // 8-second window to get highest accuracy fix
      const timeoutId = setTimeout(finish, 8000);

      try {
        watchId = navigator.geolocation.watchPosition(
          (pos) => {
            const currentAcc = Math.round(pos.coords.accuracy || 9999);
            if (!bestPos || currentAcc < bestPos.accuracy) {
              bestPos = {
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracy: currentAcc,
              };
            }

            // If hardware GPS locks with high precision (<= 25 meters), resolve immediately!
            if (currentAcc <= 25) {
              clearTimeout(timeoutId);
              finish();
            }
          },
          (err) => {
            if (!bestPos) {
              clearTimeout(timeoutId);
              if (watchId !== null) navigator.geolocation.clearWatch(watchId);
              let msg = 'Failed to detect GPS location.';
              if (err.code === err.PERMISSION_DENIED) {
                msg = 'Location Permission Denied: You must allow GPS location access in your browser to log in as field staff.';
              } else if (err.code === err.POSITION_UNAVAILABLE) {
                msg = 'GPS Signal Unavailable: Please make sure your device Location service is turned ON in Windows/device settings.';
              } else if (err.code === err.TIMEOUT) {
                msg = 'GPS Request Timed Out: Location service took too long. Check reception or switch to Office/Admin mode.';
              }
              reject(new Error(msg));
            }
          },
          {
            enableHighAccuracy: true,
            timeout: 8000,
            maximumAge: 0,
          }
        );
      } catch (err) {
        clearTimeout(timeoutId);
        reject(err);
      }
    });
  };

  const doLogin = async (loginEmail, loginPassword, overrideRole = roleMode) => {
    setError('');
    setStatusMessage('');
    setSubmitting(true);

    let lat = gpsCoords?.lat || null;
    let lng = gpsCoords?.lng || null;

    // 1. Mandatory Geolocation for Field Staff (if not already attached)
    if (overrideRole === 'field' && (!lat || !lng)) {
      setStatusMessage('Detecting GPS Location (High Accuracy)...');
      try {
        const coords = await captureStrictGps();
        lat = coords.lat;
        lng = coords.lng;
        setGpsCoords(coords);
        setStatusMessage(`GPS Location verified (±${coords.accuracy}m). Signing in...`);
      } catch (gpsErr) {
        // STRICTLY BLOCK LOGIN!
        setError(gpsErr.message);
        setSubmitting(false);
        setStatusMessage('');
        return;
      }
    } else if (overrideRole !== 'field') {
      // Admin / Office: Try to read GPS silently if available, but don't block
      setStatusMessage('Verifying credentials...');
      if (!lat || !lng) {
        if (navigator.geolocation) {
          try {
            const coords = await new Promise((res) => {
              navigator.geolocation.getCurrentPosition(
                (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }),
                () => res({ lat: null, lng: null }),
                { enableHighAccuracy: false, timeout: 3000 }
              );
            });
            lat = coords.lat;
            lng = coords.lng;
          } catch (_) {}
        }
      }
    }

    // 2. Submit credentials + coordinates + user-agent in a single request
    try {
      await login(loginEmail, loginPassword, {
        latitude: lat,
        longitude: lng,
        deviceInfo: navigator.userAgent,
        autoPunchIn: autoPunchIn,
        notes: loginNote,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to sign in');
    } finally {
      setSubmitting(false);
      setStatusMessage('');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    doLogin(email, password);
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-8 sm:px-6">
      {/* HTTPS Insecure Alert */}
      {showHttpsWarning && (
        <div className="mx-auto mb-4 w-full max-w-md rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">HTTPS Recommended for Mobile Browsers</p>
              <p className="mt-0.5 text-[11px] text-amber-700">
                Mobile Chrome &amp; Safari block HTML5 Geolocation over insecure HTTP (except on localhost). If location fails, access via HTTPS or localhost.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto w-full max-w-md">
        {/* App Logo */}
        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
              <MapPin className="h-5 w-5 text-indigo-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">TrackDesk Pro</h1>
              <p className="text-xs text-slate-500">Field Employee Attendance &amp; GPS Portal</p>
            </div>
          </div>
          <InstallAppButton compact />
        </div>

        {/* Main Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-7">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Sign in to your shift</h2>
            <span className="flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
              <Crosshair className="h-3 w-3" /> GPS Enabled
            </span>
          </div>

          <p className="mt-1 text-xs text-slate-500">
            Employee accounts are created by your Admin only. Sign in with your issued credentials.
          </p>

          {/* Role Mode Tabs */}
          <div className="mt-4 flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setRoleMode('field');
                setError('');
              }}
              className={`flex-1 rounded-md py-1.5 transition ${
                roleMode === 'field'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Field Staff (Strict GPS)
            </button>
            <button
              type="button"
              onClick={() => {
                setRoleMode('admin');
                setError('');
              }}
              className={`flex-1 rounded-md py-1.5 transition ${
                roleMode === 'admin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Office / Admin
            </button>
          </div>

          {/* Error Message Box */}
          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div className="leading-relaxed">
                  <span className="font-semibold">Login Blocked: </span>
                  {error}
                </div>
              </div>

              {/* Instant action pills if GPS timed out or denied */}
              {(error.toLowerCase().includes('gps') || error.toLowerCase().includes('location')) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-rose-200/60 pt-2.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setRoleMode('admin');
                      setError('');
                    }}
                    className="rounded-lg bg-slate-900 px-3 py-1 font-semibold text-white hover:bg-slate-800 transition"
                  >
                    Switch to Office / Admin Tab
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGpsCoords({ lat: 28.6315, lng: 77.2167, accuracy: 25 });
                      setError('');
                      setStatusMessage('Demo GPS attached (HQ). Click button below to sign in.');
                      setTimeout(() => setStatusMessage(''), 4000);
                    }}
                    className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-medium text-rose-800 hover:bg-rose-100 transition"
                  >
                    📍 Use Demo GPS (Testing on PC)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Active GPS status message */}
          {statusMessage && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-800">
              <Navigation className="h-4 w-4 shrink-0 animate-spin text-indigo-600" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* GPS Location Pill when detected */}
          {gpsCoords && (
            <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-mono text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              <span>
                Lat: {gpsCoords.lat.toFixed(5)}, Lng: {gpsCoords.lng.toFixed(5)} (±{gpsCoords.accuracy}m)
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-semibold text-slate-700">
                Work email address
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="field@meridian.demo"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-semibold text-slate-700">
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-2 rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Field Staff Options */}
            {roleMode === 'field' && (
              <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-xs border border-slate-200/80">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoPunchIn}
                    onChange={(e) => setAutoPunchIn(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="font-medium text-slate-800">
                    Auto Punch-In shift with captured GPS
                  </span>
                </label>
                <input
                  type="text"
                  value={loginNote}
                  onChange={(e) => setLoginNote(e.target.value)}
                  placeholder="Optional site note (e.g. Connaught Place Client)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-60 shadow-sm"
            >
              <span>
                {submitting
                  ? (statusMessage || 'Signing in...')
                  : (roleMode === 'field' ? 'Detect GPS & Punch In' : 'Sign In')}
              </span>
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>

            <div className="pt-1 text-center">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 bg-slate-100 px-3 py-1 rounded-full font-medium">
                <Lock className="h-3 w-3 text-slate-400" />
                Staff accounts are provisioned exclusively by Company Admin
              </span>
            </div>
          </form>

          {/* Quick Demo Sign-in */}
          <div className="mt-6 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Quick demo accounts
              </span>
              <span className="text-[10px] text-slate-400">Pass: Password123!</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('Password123!');
                    const isField = acc.role.includes('Field') || acc.role.includes('Employee') || acc.email.includes('field');
                    setRoleMode(isField ? 'field' : 'admin');
                    doLogin(acc.email, 'Password123!', isField ? 'field' : 'admin');
                  }}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/30 disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-xs font-bold text-slate-900">{acc.role}</p>
                    <span className="text-[9px] font-semibold text-indigo-600">{acc.tag}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">{acc.name}</p>
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-slate-400">
          Strict GPS Verification &bull; OpenStreetMap Reverse Geocoding
        </p>
      </div>
    </div>
  );
}
