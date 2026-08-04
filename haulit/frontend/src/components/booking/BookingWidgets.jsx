import { Link } from 'react-router-dom';
import { MapPin, ArrowRight } from 'lucide-react';
import { Badge, Card } from '../ui/primitives';

const STEPS = [
  { key: 'requested', label: 'Booking placed' },
  { key: 'accepted', label: 'Mover assigned' },
  { key: 'en_route_to_pickup', label: 'Mover en route to pickup' },
  { key: 'arrived_at_pickup', label: 'Arrived at pickup' },
  { key: 'loaded', label: 'Items loaded' },
  { key: 'in_transit', label: 'In transit' },
  { key: 'arrived_at_dropoff', label: 'Arrived at drop-off' },
  { key: 'completed', label: 'Delivered' },
];

const STATUS_BADGE = {
  requested: { label: 'Requested', color: 'neutral' },
  accepted: { label: 'Accepted', color: 'navy' },
  en_route_to_pickup: { label: 'En route to pickup', color: 'navy' },
  arrived_at_pickup: { label: 'At pickup', color: 'navy' },
  loaded: { label: 'Loaded', color: 'navy' },
  in_transit: { label: 'In transit', color: 'amber' },
  arrived_at_dropoff: { label: 'At drop-off', color: 'amber' },
  completed: { label: 'Delivered', color: 'moss' },
  cancelled: { label: 'Cancelled', color: 'danger' },
  disputed: { label: 'Disputed', color: 'danger' },
};

export function StatusBadge({ status }) {
  const entry = STATUS_BADGE[status] || { label: status, color: 'neutral' };
  return <Badge color={entry.color}>{entry.label}</Badge>;
}

/**
 * The one deliberate flourish in this app's design: a waybill-style
 * manifest stepper (numbered stamps + a perforated connecting line),
 * since a literal sequential shipment history is exactly what a paper
 * waybill records — the numbering earns its place here.
 */
export function StatusTimeline({ status }) {
  if (status === 'cancelled' || status === 'disputed') {
    return (
      <Card className="p-4">
        <StatusBadge status={status} />
        <p className="mt-2 text-sm text-slate">
          {status === 'cancelled' ? 'This booking was cancelled.' : 'This booking is under review.'}
        </p>
      </Card>
    );
  }

  const currentIndex = STEPS.findIndex((s) => s.key === status);

  return (
    <Card className="p-5">
      <ol>
        {STEPS.map((step, i) => {
          const done = i < currentIndex;
          const current = i === currentIndex;
          return (
            <li key={step.key} className="relative flex gap-3 pb-6 last:pb-0">
              {i < STEPS.length - 1 && (
                <span
                  className="waybill-perforation absolute left-3.5 top-8 h-full w-px -translate-x-1/2"
                  style={{ backgroundImage: 'none', borderLeft: '2px dotted var(--color-line)' }}
                  aria-hidden="true"
                />
              )}
              <span
                className={`font-mono flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  current
                    ? 'bg-amber text-white'
                    : done
                      ? 'bg-navy text-white'
                      : 'bg-white text-slate/60 border border-line'
                }`}
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className={`pt-0.5 text-sm ${current ? 'font-semibold text-ink' : done ? 'text-ink' : 'text-slate/60'}`}>
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

export function BookingCard({ booking, to }) {
  return (
    <Link to={to}>
      <Card className="p-4 transition-shadow hover:shadow-md">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-slate">{booking.code}</span>
          <StatusBadge status={booking.status} />
        </div>
        <div className="mt-3 flex items-center gap-2 text-sm text-ink">
          <MapPin className="h-4 w-4 shrink-0 text-navy" aria-hidden="true" />
          <span className="truncate">{booking.pickup.address}</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate" aria-hidden="true" />
          <span className="truncate">{booking.dropoff.address}</span>
        </div>
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-slate">{new Date(booking.createdAt).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}</span>
          <span className="font-display font-semibold text-ink">KES {booking.estimatedFare.toLocaleString()}</span>
        </div>
      </Card>
    </Link>
  );
}
