import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import client from '../../api/client';
import { ResponsiveShell } from '../../components/layout/ResponsiveShell';
import { MapPicker } from '../../components/map/MapPicker';
import { Button, Card, Input, Select } from '../../components/ui/primitives';

const CATEGORIES = ['small', 'medium', 'large', 'appliance', 'fragile'];

// Mirrors backend/src/config/env.js pricing defaults, for a responsive live
// estimate as the customer builds their order. The backend recomputes the
// authoritative total on submit — this is a preview only, never the charge.
const PRICING_PREVIEW = {
  baseFare: 300,
  perKmRate: 50,
  twoPersonSurcharge: 500,
  itemBaseRates: { small: 200, medium: 500, large: 1000, appliance: 1500, fragile: 700 },
};

function haversineKm(a, b) {
  if (!a || !b) return 0;
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function estimate(distanceKm, items) {
  const distanceCharge = distanceKm * PRICING_PREVIEW.perKmRate;
  let itemsCharge = 0;
  let needsTwoPerson = false;
  for (const item of items) {
    itemsCharge += (PRICING_PREVIEW.itemBaseRates[item.category] || 0) * (item.quantity || 1);
    if (item.requiresTwoPerson) needsTwoPerson = true;
  }
  const surcharge = needsTwoPerson ? PRICING_PREVIEW.twoPersonSurcharge : 0;
  return Math.round((PRICING_PREVIEW.baseFare + distanceCharge + itemsCharge + surcharge) * 100) / 100;
}

let itemSeq = 0;
const newItem = () => ({ localId: itemSeq++, category: 'small', description: '', quantity: 1, requiresTwoPerson: false });

export default function NewBooking() {
  const navigate = useNavigate();
  const [pickup, setPickup] = useState(null);
  const [dropoff, setDropoff] = useState(null);
  const [items, setItems] = useState([newItem()]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const distanceKm = useMemo(() => haversineKm(pickup, dropoff), [pickup, dropoff]);
  const estimatedTotal = useMemo(() => estimate(distanceKm, items), [distanceKm, items]);

  const updateItem = (localId, patch) =>
    setItems((list) => list.map((i) => (i.localId === localId ? { ...i, ...patch } : i)));
  const removeItem = (localId) => setItems((list) => list.filter((i) => i.localId !== localId));

  const canSubmit = pickup && dropoff && items.every((i) => i.description.trim().length > 0) && !submitting;

  const handleSubmit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const { data } = await client.post('/bookings', {
        pickup,
        dropoff,
        notes: notes || undefined,
        items: items.map(({ category, description, quantity, requiresTwoPerson }) => ({
          category,
          description,
          quantity,
          requiresTwoPerson,
        })),
      });
      navigate(`/app/track/${data.booking.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveShell>
      <h1 className="font-display text-2xl font-bold text-ink">Book a move</h1>

      <div className="mt-6 space-y-6">
        <Card className="space-y-4 p-4">
          <MapPicker label="Pickup location" value={pickup} onChange={setPickup} />
          <MapPicker label="Drop-off location" value={dropoff} onChange={setDropoff} />
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-ink">Items</h2>
            <button
              type="button"
              onClick={() => setItems((list) => [...list, newItem()])}
              className="flex items-center gap-1 text-sm font-semibold text-navy"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add item
            </button>
          </div>

          <div className="mt-4 space-y-4">
            {items.map((item, idx) => (
              <div key={item.localId} className="rounded-lg border border-line p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase text-slate">Item {idx + 1}</span>
                  {items.length > 1 && (
                    <button type="button" onClick={() => removeItem(item.localId)} aria-label="Remove item">
                      <Trash2 className="h-4 w-4 text-danger" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Description"
                    placeholder="e.g. 3-seater sofa"
                    value={item.description}
                    onChange={(e) => updateItem(item.localId, { description: e.target.value })}
                  />
                  <Select label="Category" value={item.category} onChange={(e) => updateItem(item.localId, { category: e.target.value })}>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                  <Input
                    label="Quantity"
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) => updateItem(item.localId, { quantity: Math.max(1, Number(e.target.value)) })}
                  />
                  <label className="flex items-center gap-2 pt-6 text-sm text-ink">
                    <input
                      type="checkbox"
                      checked={item.requiresTwoPerson}
                      onChange={(e) => updateItem(item.localId, { requiresTwoPerson: e.target.checked })}
                      className="h-4 w-4"
                    />
                    Needs two people to carry
                  </label>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <Input label="Notes for your mover (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Gate code, fragile items, parking instructions" />
        </Card>

        <Card className="flex items-center justify-between p-4">
          <div>
            <p className="text-sm text-slate">Estimated fare{distanceKm > 0 && ` · ${distanceKm.toFixed(1)} km`}</p>
            <p className="font-display text-2xl font-bold text-ink">KES {estimatedTotal.toLocaleString()}</p>
          </div>
          <Button variant="accent" disabled={!canSubmit} loading={submitting} onClick={handleSubmit}>
            Request booking
          </Button>
        </Card>

        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </ResponsiveShell>
  );
}
