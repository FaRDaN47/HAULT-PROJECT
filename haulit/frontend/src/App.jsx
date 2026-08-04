import { useEffect, Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/auth.store';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { Spinner } from './components/ui/primitives';

// Route-level code splitting: each page (and everything it alone depends
// on — react-leaflet for the map pages, in particular) only downloads when
// that route is actually visited. Meaningful on the low-connectivity mobile
// networks this app targets, where every unnecessary KB has a real cost.
const Landing = lazy(() => import('./pages/Landing'));
const Auth = lazy(() => import('./pages/Auth'));
const CustomerDashboard = lazy(() => import('./pages/customer/Dashboard'));
const NewBooking = lazy(() => import('./pages/customer/NewBooking'));
const TrackBooking = lazy(() => import('./pages/customer/TrackBooking'));
const MoverDashboard = lazy(() => import('./pages/mover/MoverDashboard'));
const ActiveJob = lazy(() => import('./pages/mover/ActiveJob'));

function RouteFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner className="h-8 w-8 text-navy" />
    </div>
  );
}

export default function App() {
  const fetchMe = useAuthStore((s) => s.fetchMe);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Auth mode="login" />} />
          <Route path="/register" element={<Auth mode="register" />} />

          <Route
            path="/app/dashboard"
            element={
              <ProtectedRoute role="customer">
                <CustomerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/new-booking"
            element={
              <ProtectedRoute role="customer">
                <NewBooking />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/track/:id"
            element={
              <ProtectedRoute role="customer">
                <TrackBooking />
              </ProtectedRoute>
            }
          />

          <Route
            path="/app/mover"
            element={
              <ProtectedRoute role="mover">
                <MoverDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/mover/job/:id"
            element={
              <ProtectedRoute role="mover">
                <ActiveJob />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
