import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ClipboardList,
  Clock,
  Compass,
  LogOut,
  MapPin,
  Menu,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getInitials } from '../lib/format';
import InstallAppButton from './InstallAppButton';

const NAV_ITEMS = [
  { to: '/', label: 'My Shift & Overview', icon: Compass, roles: ['admin', 'employee'] },
  { to: '/work-details', label: 'Work Details & Timeline', icon: Clock, roles: ['admin', 'employee'] },
  { to: '/live-map', label: 'Live Field & Office Map', icon: MapPin, roles: ['admin'] },
  { to: '/attendance', label: 'Attendance & Reports', icon: ClipboardList, roles: ['admin', 'employee'] },
  { to: '/team', label: 'Team & Office Policy', icon: Users, roles: ['admin'] },
];

function BrandMark() {
  return (
    <svg viewBox="0 0 28 28" className="h-7 w-7 shrink-0" fill="none" aria-hidden="true">
      <rect width="28" height="28" rx="7" fill="#0F172A" />
      <path
        d="M14 7.5C10.96 7.5 8.5 9.96 8.5 13C8.5 17 14 21.5 14 21.5C14 21.5 19.5 17 19.5 13C19.5 9.96 17.04 7.5 14 7.5Z"
        stroke="#FFFFFF"
        strokeWidth="1.8"
      />
      <circle cx="14" cy="13" r="2.2" fill="#3B82F6" />
    </svg>
  );
}

export default function Layout() {
  const { user, settings, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user?.role));
  const currentTitle =
    visibleNav.find((item) => item.to === location.pathname)?.label || 'TrackDesk';

  const SidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        <div className="flex h-16 items-center gap-3 border-b border-slate-200/80 px-5">
          <BrandMark />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tracking-tight text-slate-900">
              TrackDesk
            </p>
            <p className="truncate text-[11px] text-slate-500">
              {settings?.org_name || 'Meridian Services'}
            </p>
          </div>
        </div>

        <nav className="space-y-1 px-3 py-4">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${isActive
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200/80 p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-medium text-white">
            {getInitials(user?.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-slate-900">{user?.name}</p>
            <p className="truncate text-[11px] capitalize text-slate-500">
              {user?.role} · {user?.work_type}
            </p>
          </div>
        </div>
        <div className="mb-2">
          <InstallAppButton />
        </div>
        <button
          type="button"
          onClick={logout}
          className="mt-1 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
        >
          <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Sign out of portal</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-slate-200/90 bg-white lg:block">
        <SidebarContent />
      </aside>

      <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <span className="text-sm font-semibold text-slate-900">{currentTitle}</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="rounded-md p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="fixed inset-0 bg-slate-900/35" onClick={() => setMobileOpen(false)} />
          <div className="fixed inset-y-0 left-0 w-64 border-r border-slate-200 bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Close menu"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent />
          </div>
        </div>
      )}

      <main className="lg:pl-60">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 print-container">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
