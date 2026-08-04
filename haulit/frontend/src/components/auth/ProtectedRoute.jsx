import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';
import { Spinner } from '../ui/primitives';

export function ProtectedRoute({ children, role }) {
  const { user, status } = useAuthStore();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Spinner className="h-8 w-8 text-navy" />
      </div>
    );
  }

  if (status === 'anonymous') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (role && user.role !== role) {
    // Signed in, but this route belongs to the other role — send them to their own home.
    return <Navigate to={user.role === 'mover' ? '/app/mover' : '/app/dashboard'} replace />;
  }

  return children;
}
