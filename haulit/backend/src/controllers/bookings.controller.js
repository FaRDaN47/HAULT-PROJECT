const { query, withTransaction } = require('../config/db');
const { asyncHandler, haversineKm, generateBookingCode } = require('../utils/helpers');
const { AppError } = require('../middleware/error.middleware');
const stateMachine = require('../services/booking-state-machine');
const pricingService = require('../services/pricing.service');
const escrowService = require('../services/escrow.service');
const { emitToBooking } = require('../sockets');

const ITEM_CATEGORIES = ['small', 'medium', 'large', 'appliance', 'fragile'];

/**
 * Placeholder cancellation policy (open product decision #1 — Technical Plan
 * Section 12). Swap this function's body once the real policy is decided;
 * every caller reads only { feePercent } from it, so nothing else changes.
 */
function cancellationOutcome(booking) {
  const freeStatuses = ['requested'];
  const partialFeeStatuses = ['accepted', 'en_route_to_pickup'];
  const noRefundStatuses = ['arrived_at_pickup', 'loaded', 'in_transit', 'arrived_at_dropoff'];

  if (freeStatuses.includes(booking.status)) return { feePercent: 0 };
  if (partialFeeStatuses.includes(booking.status)) return { feePercent: 20 };
  if (noRefundStatuses.includes(booking.status)) return { feePercent: 100 };
  throw new AppError(`Booking in status "${booking.status}" cannot be cancelled.`, 400, 'INVALID_TRANSITION');
}

function serializeBooking(booking, items = [], history = []) {
  return {
    id: booking.id,
    code: booking.booking_code,
    status: booking.status,
    customerId: booking.customer_id,
    moverId: booking.mover_id,
    pickup: { address: booking.pickup_address, lat: Number(booking.pickup_lat), lng: Number(booking.pickup_lng) },
    dropoff: { address: booking.dropoff_address, lat: Number(booking.dropoff_lat), lng: Number(booking.dropoff_lng) },
    distanceKm: Number(booking.distance_km),
    scheduledAt: booking.scheduled_at,
    estimatedFare: Number(booking.estimated_fare),
    finalFare: booking.final_fare ? Number(booking.final_fare) : null,
    paymentStatus: booking.payment_status,
    cancellationFee: booking.cancellation_fee ? Number(booking.cancellation_fee) : null,
    notes: booking.notes,
    createdAt: booking.created_at,
    updatedAt: booking.updated_at,
    items: items.map((i) => ({
      id: i.id,
      category: i.category,
      description: i.description,
      quantity: i.quantity,
      requiresTwoPerson: i.requires_two_person,
    })),
    history: history.map((h) => ({ from: h.from_status, to: h.to_status, note: h.note, at: h.created_at })),
  };
}

/** IDOR guard: every read/write route for a specific booking runs through this. */
async function assertOwnership(booking, user) {
  if (user.role === 'admin') return;
  if (booking.customer_id === user.id) return;
  if (booking.mover_id === user.id) return;
  throw new AppError('You do not have access to this booking.', 403, 'FORBIDDEN');
}

async function fetchBookingOr404(id) {
  const { rows } = await query(`SELECT * FROM bookings WHERE id = $1`, [id]);
  if (!rows[0]) throw new AppError('Booking not found.', 404, 'NOT_FOUND');
  return rows[0];
}

const createBooking = asyncHandler(async (req, res) => {
  const { pickup, dropoff, items, scheduledAt, notes } = req.body;

  if (!pickup?.address || pickup.lat == null || pickup.lng == null) {
    throw new AppError('pickup.address, pickup.lat and pickup.lng are required.', 422, 'VALIDATION_ERROR');
  }
  if (!dropoff?.address || dropoff.lat == null || dropoff.lng == null) {
    throw new AppError('dropoff.address, dropoff.lat and dropoff.lng are required.', 422, 'VALIDATION_ERROR');
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('At least one item is required.', 422, 'VALIDATION_ERROR');
  }
  for (const item of items) {
    if (!ITEM_CATEGORIES.includes(item.category) || !item.description) {
      throw new AppError('Each item needs a valid category and description.', 422, 'VALIDATION_ERROR');
    }
  }

  const distanceKm = haversineKm(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng);
  const estimate = pricingService.estimateFare(distanceKm, items);
  const bookingCode = generateBookingCode();

  const { booking, savedItems } = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO bookings
         (booking_code, customer_id, pickup_address, pickup_lat, pickup_lng,
          dropoff_address, dropoff_lat, dropoff_lng, distance_km, scheduled_at,
          estimated_fare, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [
        bookingCode, req.user.id, pickup.address, pickup.lat, pickup.lng,
        dropoff.address, dropoff.lat, dropoff.lng, distanceKm.toFixed(2), scheduledAt || null,
        estimate.total, notes || null,
      ]
    );
    const newBooking = rows[0];

    const insertedItems = [];
    for (const item of items) {
      const { rows: itemRows } = await client.query(
        `INSERT INTO booking_items (booking_id, category, description, quantity, requires_two_person)
         VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [newBooking.id, item.category, item.description, item.quantity || 1, Boolean(item.requiresTwoPerson)]
      );
      insertedItems.push(itemRows[0]);
    }

    await client.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, note)
       VALUES ($1, NULL, 'requested', $2, 'Booking created')`,
      [newBooking.id, req.user.id]
    );

    return { booking: newBooking, savedItems: insertedItems };
  });

  res.status(201).json({ booking: serializeBooking(booking, savedItems), priceBreakdown: estimate });
});

/**
 * Open job board for movers.
 *
 * Only shows open jobs to movers who are currently "online" (is_available).
 * This fixes the availability bug where an offline mover could still receive
 * and accept jobs — the board is now gated on the same availability signal
 * that acceptBooking() enforces.
 */
const listAvailable = asyncHandler(async (req, res) => {
  const { rows: profileRows } = await query(`SELECT is_available FROM mover_profiles WHERE user_id = $1`, [req.user.id]);
  const isAvailable = profileRows[0]?.is_available ?? false;

  // An offline mover sees an empty board. (Being explicit here rather than
  // silently returning an empty list keeps the semantics clear.)
  if (!isAvailable) {
    return res.json({ bookings: [] });
  }

  const { rows } = await query(
    `SELECT * FROM bookings WHERE status = 'requested' AND mover_id IS NULL ORDER BY created_at ASC LIMIT 50`
  );
  res.json({ bookings: rows.map((b) => serializeBooking(b)) });
});

/** Role-aware "my bookings". */
const listMine = asyncHandler(async (req, res) => {
  const col = req.user.role === 'mover' ? 'mover_id' : 'customer_id';
  const { rows } = await query(`SELECT * FROM bookings WHERE ${col} = $1 ORDER BY created_at DESC LIMIT 100`, [req.user.id]);
  res.json({ bookings: rows.map((b) => serializeBooking(b)) });
});

const getById = asyncHandler(async (req, res) => {
  const booking = await fetchBookingOr404(req.params.id);
  await assertOwnership(booking, req.user);

  const { rows: items } = await query(`SELECT * FROM booking_items WHERE booking_id = $1`, [booking.id]);
  const { rows: history } = await query(
    `SELECT * FROM booking_status_history WHERE booking_id = $1 ORDER BY created_at ASC`,
    [booking.id]
  );
  res.json({ booking: serializeBooking(booking, items, history) });
});

const acceptBooking = asyncHandler(async (req, res) => {
  const booking = await fetchBookingOr404(req.params.id);

  if (booking.status !== 'requested' || booking.mover_id) {
    throw new AppError('This job is no longer available.', 409, 'ALREADY_TAKEN');
  }

  const { rows: profileRows } = await query(`SELECT * FROM mover_profiles WHERE user_id = $1`, [req.user.id]);
  const profile = profileRows[0];
  if (!profile || profile.verification_status !== 'verified') {
    throw new AppError('Only verified movers can accept jobs.', 403, 'MOVER_NOT_VERIFIED');
  }
  // A mover must be "online" to accept — this is the same availability signal
  // that gates the open job board, so the two can't drift apart.
  if (!profile.is_available) {
    throw new AppError('You must go online to accept jobs. Toggle your availability in the job board.', 403, 'MOVER_OFFLINE');
  }

  const updated = await withTransaction(async (client) => {
    // status = 'requested' AND mover_id IS NULL in the WHERE clause is the
    // real race-condition guard: if two movers accept at once, only the
    // first UPDATE matches a row — the second gets rows.length === 0.
    const { rows } = await client.query(
      `UPDATE bookings SET mover_id = $1, status = 'accepted'
       WHERE id = $2 AND status = 'requested' AND mover_id IS NULL RETURNING *`,
      [req.user.id, booking.id]
    );
    if (!rows[0]) throw new AppError('This job was just taken by another mover.', 409, 'ALREADY_TAKEN');
    await client.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by)
       VALUES ($1, 'requested', 'accepted', $2)`,
      [booking.id, req.user.id]
    );
    return rows[0];
  });

  emitToBooking(booking.id, 'booking:update', { status: 'accepted', moverId: req.user.id });
  res.json({ booking: serializeBooking(updated) });
});

/** Generic mover-driven status advance. 'completed' is deliberately excluded — see confirmDelivery. */
const advanceStatus = asyncHandler(async (req, res) => {
  const { to } = req.body;
  const booking = await fetchBookingOr404(req.params.id);
  await assertOwnership(booking, req.user);

  if (booking.mover_id !== req.user.id) {
    throw new AppError('Only the assigned mover can update this booking.', 403, 'FORBIDDEN');
  }
  if (to === 'completed') {
    throw new AppError('Delivery is confirmed by the customer, not the mover — see /confirm-delivery.', 400, 'INVALID_TRANSITION');
  }
  if (!stateMachine.canTransition(booking.status, to)) {
    throw new AppError(`Cannot move from "${booking.status}" to "${to}".`, 400, 'INVALID_TRANSITION');
  }

  const updated = await withTransaction(async (client) => {
    const { rows } = await client.query(`UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *`, [to, booking.id]);
    await client.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by)
       VALUES ($1, $2, $3, $4)`,
      [booking.id, booking.status, to, req.user.id]
    );
    return rows[0];
  });

  emitToBooking(booking.id, 'booking:update', { status: to });
  res.json({ booking: serializeBooking(updated) });
});

/** The ONLY path that reaches 'completed' — and therefore the only trigger for escrow release. */
const confirmDelivery = asyncHandler(async (req, res) => {
  const booking = await fetchBookingOr404(req.params.id);
  await assertOwnership(booking, req.user);

  if (booking.customer_id !== req.user.id) {
    throw new AppError('Only the customer can confirm delivery.', 403, 'FORBIDDEN');
  }
  if (!stateMachine.canTransition(booking.status, 'completed')) {
    throw new AppError(`Cannot complete a booking in status "${booking.status}".`, 400, 'INVALID_TRANSITION');
  }

  await withTransaction(async (client) => {
    await client.query(`UPDATE bookings SET status = 'completed', final_fare = estimated_fare WHERE id = $1`, [booking.id]);
    await client.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by)
       VALUES ($1, $2, 'completed', $3)`,
      [booking.id, booking.status, req.user.id]
    );
    if (booking.payment_status === 'held') {
      await escrowService.releaseFunds(client, {
        bookingId: booking.id,
        note: 'Released on customer delivery confirmation',
        actorId: req.user.id,
      });
    }
  });

  // Re-fetch rather than trust any in-transaction RETURNING row: releaseFunds
  // updates payment_status *after* the status-update query above runs, so an
  // earlier snapshot would report stale payment_status in the response
  // (the DB itself was always correct — this only affected what the API told the caller).
  const updated = await fetchBookingOr404(booking.id);
  emitToBooking(booking.id, 'booking:update', { status: 'completed' });
  res.json({ booking: serializeBooking(updated) });
});

const cancelBooking = asyncHandler(async (req, res) => {
  const { reason } = req.body;
  const booking = await fetchBookingOr404(req.params.id);
  await assertOwnership(booking, req.user);

  const { feePercent } = cancellationOutcome(booking);

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE bookings SET status = 'cancelled', cancellation_reason = $1, cancelled_by = $2,
         cancellation_fee = ROUND(estimated_fare * $3 / 100.0, 2)
       WHERE id = $4`,
      [reason || null, req.user.id, feePercent, booking.id]
    );
    await client.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, note)
       VALUES ($1, $2, 'cancelled', $3, $4)`,
      [booking.id, booking.status, req.user.id, reason || null]
    );

    if (booking.payment_status === 'held') {
      const held = await escrowService.getHeldAmount(client, booking.id);
      const refundAmount = held * (1 - feePercent / 100);
      if (refundAmount > 0) {
        await escrowService.refundFunds(client, {
          bookingId: booking.id,
          amount: Number(refundAmount.toFixed(2)),
          note: `Refund on cancellation (fee: ${feePercent}%)`,
          actorId: req.user.id,
        });
      }
    }
  });

  // Re-fetch for the same reason as confirmDelivery above — refundFunds sets
  // payment_status after this transaction's first UPDATE, so trusting an
  // earlier RETURNING row would report it one step stale.
  const updated = await fetchBookingOr404(booking.id);
  emitToBooking(booking.id, 'booking:update', { status: 'cancelled' });
  res.json({ booking: serializeBooking(updated) });
});

const raiseDispute = asyncHandler(async (req, res) => {
  const { reason } = req.body;
  if (!reason) throw new AppError('A reason is required to raise a dispute.', 422, 'VALIDATION_ERROR');

  const booking = await fetchBookingOr404(req.params.id);
  await assertOwnership(booking, req.user);

  if (!stateMachine.canTransition(booking.status, 'disputed')) {
    throw new AppError(`Cannot dispute a booking in status "${booking.status}".`, 400, 'INVALID_TRANSITION');
  }

  await withTransaction(async (client) => {
    await client.query(`INSERT INTO disputes (booking_id, raised_by, reason) VALUES ($1, $2, $3)`, [
      booking.id, req.user.id, reason,
    ]);
    await client.query(`UPDATE bookings SET status = 'disputed' WHERE id = $1`, [booking.id]);
    await client.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, note)
       VALUES ($1, $2, 'disputed', $3, $4)`,
      [booking.id, booking.status, req.user.id, reason]
    );
  });

  emitToBooking(booking.id, 'booking:update', { status: 'disputed' });
  res.json({ ok: true });
});

module.exports = {
  createBooking,
  listAvailable,
  listMine,
  getById,
  acceptBooking,
  advanceStatus,
  confirmDelivery,
  cancelBooking,
  raiseDispute,
};
