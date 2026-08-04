import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PackageSearch, Plus } from 'lucide-react';
import client from '../../api/client';
import { ResponsiveShell } from '../../components/layout/ResponsiveShell';
import { BookingCard } from '../../components/booking/BookingWidgets';
import { Button, EmptyState, Spinner } from '../../components/ui/primitives';

export default function CustomerDashboard() {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    client
      .get('/bookings/mine')
      .then(({ data }) => setBookings(data.bookings))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <ResponsiveShell>
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold text-ink">Your bookings</h1>
        <Link to="/app/new-booking" className="hidden md:block">
          <Button variant="accent">
            <Plus className="h-4 w-4" aria-hidden="true" /> New booking
          </Button>
        </Link>
      </div>

      <div className="mt-6 space-y-3">
        {error && <p className="text-sm text-danger">{error}</p>}
        {!bookings && !error && (
          <div className="flex justify-center py-12">
            <Spinner className="h-6 w-6 text-navy" />
          </div>
        )}
        {bookings?.length === 0 && (
          <EmptyState
            icon={PackageSearch}
            title="No bookings yet"
            description="When you book a move, it'll show up here with live tracking and status updates."
            action={
              <Link to="/app/new-booking">
                <Button variant="accent">Book your first move</Button>
              </Link>
            }
          />
        )}
        {bookings?.map((b) => (
          <BookingCard key={b.id} booking={b} to={`/app/track/${b.id}`} />
        ))}
      </div>
    </ResponsiveShell>
  );
}
