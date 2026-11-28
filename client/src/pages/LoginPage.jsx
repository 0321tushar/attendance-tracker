import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Lock, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  { role: 'Admin', name: 'Aarav Mehta', email: 'admin@meridian.demo', tag: 'All access' },
  { role: 'Manager', name: 'Priya Nair', email: 'manager@meridian.demo', tag: 'Field Services' },
  { role: 'Field Staff', name: 'Rohan Kapoor', email: 'field@meridian.demo', tag: 'Ready to clock in' },
  { role: 'Office Staff', name: 'Ananya Verma', email: 'office@meridian.demo', tag: 'Ready to clock out' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const doLogin = async (loginEmail, loginPassword) => {
    setError('');
    setSubmitting(true);
    try {
      await login(loginEmail, loginPassword);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    doLogin(email, password);
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-7 flex items-center gap-3">
          <svg viewBox="0 0 28 28" className="h-8 w-8" fill="none" aria-hidden="true">
            <rect width="28" height="28" rx="7" fill="#0F172A" />
            <path
              d="M14 7.5C10.96 7.5 8.5 9.96 8.5 13C8.5 17 14 21.5 14 21.5C14 21.5 19.5 17 19.5 13C19.5 9.96 17.04 7.5 14 7.5Z"
              stroke="#FFFFFF"
              strokeWidth="1.8"
            />
            <circle cx="14" cy="13" r="2.2" fill="#3B82F6" />
          </svg>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">TrackDesk</h1>
            <p className="text-xs text-slate-500">Field &amp; Office Attendance Portal</p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-7">
          <h2 className="text-base font-semibold text-slate-900">Sign in to your account</h2>
          <p className="mt-1 text-xs text-slate-500">
            Clock in for office or field duty, log site visits, and clock out when work is over.
          </p>

          {error && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-slate-700">
                Work email
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-medium text-slate-700">
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Quick demo sign-in
              </span>
              <span className="text-[11px] text-slate-400">Password: Password123!</span>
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
                    doLogin(acc.email, 'Password123!');
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left transition hover:border-slate-300 hover:bg-slate-100 disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-xs font-medium text-slate-900">{acc.role}</p>
                    <span className="text-[10px] text-slate-400">{acc.tag}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">{acc.name}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
