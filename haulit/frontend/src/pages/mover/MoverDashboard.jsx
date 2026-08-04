import { useEffect, useState } from 'react';
import { Truck } from 'lucide-react';
import client from '../../api/client';
import { useAuthStore } from '../../store/auth.store';
import { ResponsiveShell } from '../../components/layout/ResponsiveShell';
import { BookingCard } from '../../components/booking/BookingWidgets';
import { Card, EmptyState, Spinner } from '../../components/ui/primitives';

export default function MoverDashboard() {
  const user = useAuthStore((s) => s.user);
  const fetchMe = useAuthStore((s) => s.fetchMe);
  const [available, setAvailable] = useState(null);
  const [mine, setMine] = useState(null);
  const [error, setError] = useState(null);
  const [togglingAvailability, setTogglingAvailability] = useState(false);

  const load = () => {
    client.get('/bookings/available').then(({ data }) => setAvailable(data.bookings)).catch((err) => setError(err.message));
    client.get('/bookings/mine').then(({ data }) => setMine(data.bookings)).catch((err) => setError(err.message));
  };

  useEffect(load, []);

  const isVerified = user?.moverProfile?.verificationStatus === 'verified';
  const isAvailable = user?.moverProfile?.isAvailable;

  const toggleAvailability = async () => {
    setTogglingAvailability(true);
    try {
      await client.patch('/movers/me/availability', { isAvailable: !isAvailable });
      await fetchMe();
    } catch (err) {
      setError(err.message);
    } finally {
      setTogglingAvailability(false);
    }
  };

  const activeJobs = mine?.filter((b) => !['completed', 'cancelled'].includes(b.status)) || [];
  const pastJobs = mine?.filter((b) => ['completed', 'cancelled'].includes(b.status)) || [];

  return (
    <ResponsiveShell>
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold text-ink">Job board</h1>
        <button
          onClick={toggleAvailability}
          disabled={!isVerified || togglingAvailability}
          className={`min-h-11 rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-50 ${
            isAvailable ? 'bg-moss text-white' : 'bg-slate/10 text-slate'
          }`}
        >
          {isAvailable ? 'Online' : 'Offline'}
        </button>
      </div>

      {!isVerified && (
        <Card className="mt-4 p-4 text-sm text-amber-dark">
          Your account is pending verification. You'll be able to accept jobs once an admin verifies your documents.
        </Card>
      )}

      {error && <p className="mt-4 text-sm text-danger">{error}</p>}

      {activeJobs.length > 0 && (
        <section className="mt-6">
          <h2 className="font-display text-base font-semibold text-ink">Your active jobs</h2>
          <div className="mt-3 space-y-3">
            {activeJobs.map((b) => (
              <BookingCard key={b.id} booking={b} to={`/app/mover/job/${b.id}`} />
            ))}
          </div>
        </section>
      )}

      <section className="mt-6">
        <h2 className="font-display text-base font-semibold text-ink">Available jobs</h2>
        <div className="mt-3 space-y-3">
          {!available && <Spinner className="h-6 w-6 text-navy" />}
          {available?.length === 0 && (
            <EmptyState
              icon={Truck}
              title="No open jobs right now"
              description="New booking requests will appear here as soon as customers create them."
            />
          )}
          {available?.map((b) => (
            <BookingCard key={b.id} booking={b} to={`/app/mover/job/${b.id}`} />
          ))}
        </div>
      </section>

      {pastJobs.length > 0 && (
        <section className="mt-6">
          <h2 className="font-display text-base font-semibold text-ink">Past jobs</h2>
          <div className="mt-3 space-y-3">
            {pastJobs.map((b) => (
              <BookingCard key={b.id} booking={b} to={`/app/mover/job/${b.id}`} />
            ))}
          </div>
        </section>
      )}
    </ResponsiveShell>
  );
}
