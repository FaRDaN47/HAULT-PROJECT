import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Phone } from 'lucide-react';
import client from '../../api/client';
import { useAuthStore } from '../../store/auth.store';
import { useBookingSocket } from '../../hooks';
import { ResponsiveShell } from '../../components/layout/ResponsiveShell';
import { LiveTrackingMap } from '../../components/map/LiveTrackingMap';
import { StatusTimeline, StatusBadge } from '../../components/booking/BookingWidgets';
import { Button, Card, Input, Spinner } from '../../components/ui/primitives';

const CANCELLABLE = ['requested', 'accepted', 'en_route_to_pickup'];

export default function TrackBooking() {
  const { id } = useParams();
  const user = useAuthStore((s) => s.user);
  const { location, bookingUpdate, paymentUpdate, connected } = useBookingSocket(id);

  const [booking, setBooking] = useState(null);
  const [moverLocation, setMoverLocation] = useState(null);
  const [isLive, setIsLive] = useState(false);
  const [error, setError] = useState(null);
  const [phone, setPhone] = useState(user?.phone || '');
  const [payMessage, setPayMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const refetch = useCallback(() => {
    client
      .get(`/bookings/${id}`)
      .then(({ data }) => setBooking(data.booking))
      .catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  // Any status or payment event means server state changed — re-fetch the
  // authoritative booking rather than trying to hand-patch individual
  // fields from two events whose status vocabularies don't quite line up.
  useEffect(() => {
    if (bookingUpdate) refetch();
  }, [bookingUpdate, refetch]);
  useEffect(() => {
    if (paymentUpdate) refetch();
  }, [paymentUpdate, refetch]);

  useEffect(() => {
    if (location) {
      setMoverLocation({ lat: location.lat, lng: location.lng });
      setIsLive(true);
    }
  }, [location]);

  // Seed the map with the last known position before any live ping arrives this session.
  useEffect(() => {
    if (!booking?.moverId) return;
    client
      .get(`/tracking/${id}/latest`)
      .then(({ data }) => {
        if (data.ping) setMoverLocation({ lat: data.ping.lat, lng: data.ping.lng });
        setIsLive(data.isLive);
      })
      .catch(() => {});
  }, [booking?.moverId, id]);

  if (!booking) {
    return (
      <ResponsiveShell>
        <div className="flex justify-center py-12">
          {error ? <p className="text-sm text-danger">{error}</p> : <Spinner className="h-6 w-6 text-navy" />}
        </div>
      </ResponsiveShell>
    );
  }

  const handlePay = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await client.post(`/payments/${id}/initiate`, { phoneNumber: phone });
      setPayMessage(data.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelivery = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await client.post(`/bookings/${id}/confirm-delivery`);
      setBooking(data.booking);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!window.confirm('Cancel this booking? Depending on how far along it is, a cancellation fee may apply.')) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await client.post(`/bookings/${id}/cancel`, { reason: 'Cancelled by customer' });
      setBooking(data.booking);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveShell>
      <div className="flex items-center justify-between">
        <div>
          <span className="font-mono text-xs font-semibold text-slate">{booking.code}</span>
          <h1 className="font-display text-2xl font-bold text-ink">Track your move</h1>
        </div>
        <StatusBadge status={booking.status} />
      </div>

      <div className="mt-6 space-y-6">
        {booking.moverId && (
          <LiveTrackingMap pickup={booking.pickup} dropoff={booking.dropoff} moverLocation={moverLocation} isLive={isLive} />
        )}

        <StatusTimeline status={booking.status} />

        {booking.paymentStatus === 'unpaid' && ['requested', 'accepted'].includes(booking.status) && (
          <Card className="space-y-3 p-4">
            <h2 className="font-display text-base font-semibold text-ink">Pay with M-Pesa</h2>
            <p className="text-sm text-slate">
              KES {booking.estimatedFare.toLocaleString()} will be held securely in escrow and only released to your mover once
              you confirm delivery.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input label="M-Pesa phone number" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" />
              <Button variant="accent" className="sm:mt-6" loading={busy} onClick={handlePay}>
                <Phone className="h-4 w-4" aria-hidden="true" /> Pay now
              </Button>
            </div>
            {payMessage && <p className="text-sm text-moss">{payMessage}</p>}
          </Card>
        )}

        {booking.paymentStatus === 'pending' && (
          <Card className="p-4 text-sm text-slate">Enter your M-Pesa PIN on your phone to complete payment — this page will update automatically.</Card>
        )}

        {['held', 'released'].includes(booking.paymentStatus) && (
          <Card className="p-4 text-sm text-moss">
            Payment {booking.paymentStatus === 'held' ? 'received and held in escrow' : 'released to your mover'}.
          </Card>
        )}

        {booking.status === 'arrived_at_dropoff' && (
          <Button variant="accent" className="w-full" loading={busy} onClick={handleConfirmDelivery}>
            Confirm delivery received
          </Button>
        )}

        {CANCELLABLE.includes(booking.status) && (
          <Button variant="ghost" className="w-full text-danger" loading={busy} onClick={handleCancel}>
            Cancel booking
          </Button>
        )}

        {error && <p className="text-sm text-danger">{error}</p>}
        {!connected && <p className="text-xs text-slate">Reconnecting to live updates…</p>}
      </div>
    </ResponsiveShell>
  );
}
