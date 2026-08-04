import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { MapPin, ArrowRight, Package } from 'lucide-react';
import client from '../../api/client';
import { useAuthStore } from '../../store/auth.store';
import { useGeolocationPing } from '../../hooks';
import { ResponsiveShell } from '../../components/layout/ResponsiveShell';
import { StatusTimeline, StatusBadge } from '../../components/booking/BookingWidgets';
import { Button, Card, Spinner } from '../../components/ui/primitives';

const ACTIVE_STATUSES = ['accepted', 'en_route_to_pickup', 'arrived_at_pickup', 'loaded', 'in_transit', 'arrived_at_dropoff'];

const NEXT_ACTION = {
  accepted: { to: 'en_route_to_pickup', label: 'Start heading to pickup' },
  en_route_to_pickup: { to: 'arrived_at_pickup', label: "I've arrived at pickup" },
  arrived_at_pickup: { to: 'loaded', label: 'Items loaded, ready to go' },
  loaded: { to: 'in_transit', label: 'Start the trip' },
  in_transit: { to: 'arrived_at_dropoff', label: "I've arrived at drop-off" },
};

export default function ActiveJob() {
  const { id } = useParams();
  const user = useAuthStore((s) => s.user);
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    client
      .get(`/bookings/${id}`)
      .then(({ data }) => setBooking(data.booking))
      .catch((err) => setError(err.message));

  useEffect(load, [id]);

  const isMine = booking?.moverId === user?.id;
  const pingEnabled = isMine && ACTIVE_STATUSES.includes(booking?.status);
  const { error: pingError } = useGeolocationPing(id, pingEnabled);

  if (!booking) {
    return (
      <ResponsiveShell>
        <div className="flex justify-center py-12">
          {error ? <p className="text-sm text-danger">{error}</p> : <Spinner className="h-6 w-6 text-navy" />}
        </div>
      </ResponsiveShell>
    );
  }

  const handleAccept = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await client.post(`/bookings/${id}/accept`);
      setBooking(data.booking);
    } catch (err) {
      setError(err.message);
      if (err.status === 409) load(); // job was taken by someone else — refresh to show its real state
    } finally {
      setBusy(false);
    }
  };

  const handleAdvance = async (to) => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await client.patch(`/bookings/${id}/status`, { to });
      setBooking(data.booking);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const nextAction = NEXT_ACTION[booking.status];

  return (
    <ResponsiveShell>
      <div className="flex items-center justify-between">
        <div>
          <span className="font-mono text-xs font-semibold text-slate">{booking.code}</span>
          <h1 className="font-display text-2xl font-bold text-ink">Job details</h1>
        </div>
        <StatusBadge status={booking.status} />
      </div>

      <div className="mt-6 space-y-6">
        <Card className="space-y-3 p-4">
          <div className="flex items-start gap-2 text-sm">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-navy" aria-hidden="true" />
            <div>
              <p className="text-xs uppercase text-slate">Pickup</p>
              <p className="text-ink">{booking.pickup.address}</p>
            </div>
          </div>
          <div className="flex items-start gap-2 text-sm">
            <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-moss" aria-hidden="true" />
            <div>
              <p className="text-xs uppercase text-slate">Drop-off</p>
              <p className="text-ink">{booking.dropoff.address}</p>
            </div>
          </div>
          <div className="flex items-start gap-2 border-t border-line pt-3 text-sm">
            <Package className="mt-0.5 h-4 w-4 shrink-0 text-slate" aria-hidden="true" />
            <div>
              <p className="text-xs uppercase text-slate">Items ({booking.distanceKm} km)</p>
              {booking.items.map((item) => (
                <p key={item.id} className="text-ink">
                  {item.quantity}× {item.description} <span className="text-slate">({item.category}{item.requiresTwoPerson ? ', 2-person' : ''})</span>
                </p>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="text-sm text-slate">Fare</span>
            <span className="font-display text-lg font-semibold text-ink">KES {booking.estimatedFare.toLocaleString()}</span>
          </div>
        </Card>

        {!isMine && booking.status === 'requested' && (
          <Button variant="accent" className="w-full" loading={busy} onClick={handleAccept}>
            Accept this job
          </Button>
        )}

        {isMine && (
          <>
            <StatusTimeline status={booking.status} />
            {nextAction && (
              <Button variant="accent" className="w-full" loading={busy} onClick={() => handleAdvance(nextAction.to)}>
                {nextAction.label}
              </Button>
            )}
            {booking.status === 'arrived_at_dropoff' && (
              <Card className="p-4 text-sm text-slate">Waiting for the customer to confirm delivery.</Card>
            )}
            {pingEnabled && pingError && <p className="text-xs text-danger">Location sharing: {pingError}</p>}
          </>
        )}

        {!isMine && booking.status !== 'requested' && (
          <Card className="p-4 text-sm text-slate">This job has already been taken.</Card>
        )}

        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </ResponsiveShell>
  );
}
