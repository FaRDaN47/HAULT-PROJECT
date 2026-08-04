const { AppError } = require('../middleware/error.middleware');

/**
 * Escrow ledger service.
 *
 * Security note (this directly addresses the escrow-manipulation risk
 * flagged in the project's security review): there is no API route that
 * takes "release" or "refund" as a client-supplied action. Every function
 * here is called from exactly one place —
 *   holdFunds    <- payments.controller.js, only after a *verified* M-Pesa
 *                    callback (never on the client's say-so)
 *   releaseFunds <- bookings.controller.js confirmDelivery, only when the
 *                    state machine allows arrived_at_dropoff -> completed,
 *                    and from the escrow-auto-release cron job
 *   refundFunds  <- bookings.controller.js cancelBooking, amount is computed
 *                    server-side from the cancellation policy, never taken
 *                    from the request body
 *
 * The ledger is append-only. Current balance/state is always derived by
 * summing rows, never by mutating a single "amount held" field — that's
 * what makes it auditable.
 */

async function holdFunds(client, { bookingId, paymentId, amount }) {
  await client.query(
    `INSERT INTO escrow_transactions (booking_id, payment_id, type, amount, status, note)
     VALUES ($1, $2, 'hold', $3, 'completed', 'Funds held on payment confirmation')`,
    [bookingId, paymentId, amount]
  );
  await client.query(`UPDATE bookings SET payment_status = 'held' WHERE id = $1`, [bookingId]);
}

async function releaseFunds(client, { bookingId, note, actorId = null }) {
  const held = await getHeldAmount(client, bookingId);
  if (held <= 0) {
    throw new AppError('No held funds to release for this booking.', 400, 'NO_ESCROW_BALANCE');
  }
  await client.query(
    `INSERT INTO escrow_transactions (booking_id, type, amount, status, note, created_by)
     VALUES ($1, 'release', $2, 'completed', $3, $4)`,
    [bookingId, held, note || 'Released to mover payout queue on delivery confirmation', actorId]
  );
  await client.query(`UPDATE bookings SET payment_status = 'released' WHERE id = $1`, [bookingId]);
  // TODO(payout-integration): this records the ledger event only. Actually
  // moving money to the mover requires Safaricom's B2C API + verified mover
  // payout details — separate Daraja product approval, flagged as follow-up.
}

async function refundFunds(client, { bookingId, amount, note, actorId = null }) {
  const held = await getHeldAmount(client, bookingId);
  if (amount > held) {
    throw new AppError('Refund amount exceeds held balance.', 400, 'REFUND_EXCEEDS_BALANCE');
  }
  await client.query(
    `INSERT INTO escrow_transactions (booking_id, type, amount, status, note, created_by)
     VALUES ($1, 'refund', $2, 'completed', $3, $4)`,
    [bookingId, amount, note, actorId]
  );
  const fullyRefunded = amount === held;
  await client.query(`UPDATE bookings SET payment_status = $2 WHERE id = $1`, [
    bookingId,
    fullyRefunded ? 'refunded' : 'partially_refunded',
  ]);
  // TODO(payout-integration): same caveat as releaseFunds — ledger only, real
  // money movement back to the customer needs the M-Pesa B2C/reversal API.
}

/** Held balance = sum(hold) - sum(release) - sum(refund) for a booking. */
async function getHeldAmount(client, bookingId) {
  const { rows } = await client.query(
    `SELECT
       COALESCE(SUM(CASE WHEN type = 'hold' THEN amount ELSE 0 END), 0) -
       COALESCE(SUM(CASE WHEN type IN ('release', 'refund') THEN amount ELSE 0 END), 0)
       AS held
     FROM escrow_transactions WHERE booking_id = $1`,
    [bookingId]
  );
  return Number(rows[0].held);
}

module.exports = { holdFunds, releaseFunds, refundFunds, getHeldAmount };
