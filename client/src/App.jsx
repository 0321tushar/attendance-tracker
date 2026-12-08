import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import LiveMapPage from './pages/LiveMapPage';
import AttendancePage from './pages/AttendancePage';
import TeamPage from './pages/TeamPage';
import WorkDetailsPage from './pages/WorkDetailsPage';
import DevWatermark from './components/DevWatermark';

function RequireAuth({ children, roles }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-xs text-slate-500">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <DevWatermark />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route path="/" element={<DashboardPage />} />
            <Route path="/work-details" element={<WorkDetailsPage />} />
            <Route
              path="/live-map"
              element={
                <RequireAuth roles={['admin']}>
                  <LiveMapPage />
                </RequireAuth>
              }
            />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route
              path="/team"
              element={
                <RequireAuth roles={['admin']}>
                  <TeamPage />
                </RequireAuth>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
