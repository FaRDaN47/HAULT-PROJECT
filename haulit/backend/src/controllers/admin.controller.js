const { query, withTransaction } = require('../config/db');
const { asyncHandler } = require('../utils/helpers');
const { AppError } = require('../middleware/error.middleware');
const { emitToBooking } = require('../sockets');

/**
 * Admin endpoints — dispute resolution and mover verification.
 *
 * There is no self-service path to an admin account (auth.controller.js
 * rejects role 'admin' on register), and every route here is guarded by
 * requireRole('admin'). These are the two operational surfaces the README
 * flagged as intentionally absent from the first pass.
 */

/** Overview: counts + recent disputes + pending mover verifications. */
const getDashboard = asyncHandler(async (req, res) => {
  const totals = await query(`
    SELECT
      (SELECT COUNT(*) FROM users WHERE role = 'mover') AS movers,
      (SELECT COUNT(*) FROM users WHERE role = 'customer') AS customers,
      (SELECT COUNT(*) FROM bookings) AS bookings,
      (SELECT COUNT(*) FROM disputes WHERE status = 'open') AS open_disputes,
      (SELECT COUNT(*) FROM mover_profiles WHERE verification_status = 'pending') AS pending_verifications
  `);

  const { rows: disputes } = await query(`
    SELECT d.*, b.booking_code, b.status AS booking_status
    FROM disputes d
    JOIN bookings b ON b.id = d.booking_id
    ORDER BY d.created_at DESC LIMIT 50
  `);

  const { rows: pendingMovers } = await query(`
    SELECT u.id, u.full_name, u.phone, u.created_at, mp.vehicle_type, mp.vehicle_plate
    FROM mover_profiles mp
    JOIN users u ON u.id = mp.user_id
    WHERE mp.verification_status = 'pending'
    ORDER BY mp.created_at ASC LIMIT 100
  `);

  res.json({ stats: totals.rows[0], disputes, pendingMovers });
});

/** Review a pending mover: approve → 'verified', or reject with a note. */
const reviewMover = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const { decision, note } = req.body; // decision: 'approve' | 'reject'

  if (!['approve', 'reject'].includes(decision)) {
    throw new AppError('decision must be "approve" or "reject".', 422, 'VALIDATION_ERROR');
  }

  const { rows } = await query(`SELECT user_id FROM mover_profiles WHERE user_id = $1`, [userId]);
  if (!rows[0]) throw new AppError('Mover profile not found.', 404, 'NOT_FOUND');

  const newStatus = decision === 'approve' ? 'verified' : 'rejected';
  await query(`UPDATE mover_profiles SET verification_status = $1 WHERE user_id = $2`, [newStatus, userId]);

  res.json({ ok: true, verificationStatus: newStatus });
});

/** List all disputes (for the admin resolution queue). */
const listDisputes = asyncHandler(async (req, res) => {
  const { status } = req.query; // optional filter: open | resolved | rejected
  const allowed = ['open', 'resolved', 'rejected'];
  const params = [];
  let where = '';
  if (status && allowed.includes(status)) {
    params.push(status);
    where = `WHERE d.status = $1`;
  }
  const { rows } = await query(
    `SELECT d.*, b.booking_code, b.status AS booking_status, b.estimated_fare
     FROM disputes d JOIN bookings b ON b.id = d.booking_id
     ${where} ORDER BY d.created_at DESC LIMIT 100`,
    params
  );
  res.json({ disputes: rows });
});

/** Resolve a dispute: mark resolved or rejected, with a written decision. */
const resolveDispute = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, resolutionNote } = req.body; // status: 'resolved' | 'rejected'

  if (!['resolved', 'rejected'].includes(status)) {
    throw new AppError('status must be "resolved" or "rejected".', 422, 'VALIDATION_ERROR');
  }
  if (!resolutionNote) {
    throw new AppError('A resolution note is required.', 422, 'VALIDATION_ERROR');
  }

  const { rows } = await withTransaction(async (client) => {
    const { rows: disputeRows } = await client.query(
      `UPDATE disputes SET status = $1, resolution_note = $2, resolved_at = now()
       WHERE id = $3 RETURNING *`,
      [status, resolutionNote, id]
    );
    const dispute = disputeRows[0];
    if (!dispute) throw new AppError('Dispute not found.', 404, 'NOT_FOUND');

    // When a dispute is resolved, take the booking out of 'disputed' back to
    // a sensible state. If it was completed, keep it completed; otherwise
    // return it to 'completed' (the dispute was about delivery) — or to its
    // most recent pre-dispute state. We choose 'completed' when the booking
    // was already completed, else the first state the timeline recorded.
    const { rows: bookingRows } = await client.query(`SELECT status FROM bookings WHERE id = $1`, [dispute.booking_id]);
    const bookingStatus = bookingRows[0]?.status;
    if (bookingStatus === 'disputed') {
      const { rows: histRows } = await client.query(
        `SELECT from_status FROM booking_status_history
         WHERE booking_id = $1 AND to_status = 'disputed' ORDER BY created_at DESC LIMIT 1`,
        [dispute.booking_id]
      );
      const restoreStatus = histRows[0]?.from_status || 'completed';
      await client.query(`UPDATE bookings SET status = $1 WHERE id = $2`, [restoreStatus, dispute.booking_id]);
      await client.query(
        `INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, note)
         VALUES ($1, 'disputed', $2, $3, $4)`,
        [dispute.booking_id, restoreStatus, req.user.id, `Dispute ${status}: ${resolutionNote}`]
      );
      emitToBooking(dispute.booking_id, 'booking:update', { status: restoreStatus });
    }

    return disputeRows;
  });

  res.json({ dispute: rows[0] });
});

module.exports = { getDashboard, reviewMover, listDisputes, resolveDispute };
