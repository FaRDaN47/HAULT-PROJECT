const { withTransaction } = require('../config/db');
const { asyncHandler } = require('../utils/helpers');
const { AppError } = require('../middleware/error.middleware');

/**
 * Ratings — submit a 1–5 star review for a counterparty on a *completed*
 * booking, and read the rating the current user gave for a specific booking.
 *
 * Rules enforced here (they mirror real-world marketplace behavior):
 *   - Only the customer or the assigned mover can rate a booking.
 *   - Ratings are only allowed once the booking is 'completed'.
 *   - Exactly one submission per (booking, rated_by) — the schema has a
 *     UNIQUE(booking_id, rated_by) constraint, and we surface a clean 409
 *     instead of letting Postgres' constraint error leak.
 *   - You cannot rate yourself.
 *   - On success, the mover's aggregate rating_avg / rating_count in
 *     mover_profiles is recomputed inside the same transaction.
 */

async function assertCanRate(booking, user) {
  if (booking.status !== 'completed') {
    throw new AppError('You can only rate a booking after delivery is completed.', 400, 'NOT_COMPLETED');
  }
  const isCustomer = booking.customer_id === user.id;
  const isMover = booking.mover_id === user.id;
  if (!isCustomer && !isMover) {
    throw new AppError('You do not have access to this booking.', 403, 'FORBIDDEN');
  }
}

const submitRating = asyncHandler(async (req, res) => {
  const { score, comment } = req.body;
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    throw new AppError('score must be an integer between 1 and 5.', 422, 'VALIDATION_ERROR');
  }

  const { rows } = await withTransaction(async (client) => {
    const { rows: bookingRows } = await client.query(`SELECT * FROM bookings WHERE id = $1`, [req.params.bookingId]);
    const booking = bookingRows[0];
    if (!booking) throw new AppError('Booking not found.', 404, 'NOT_FOUND');
    await assertCanRate(booking, req.user);

    const ratedUserId = req.user.role === 'mover' ? booking.customer_id : booking.mover_id;
    if (ratedUserId === req.user.id) {
      throw new AppError('You cannot rate yourself.', 400, 'SELF_RATING');
    }
    if (!ratedUserId) {
      throw new AppError('This booking has no counterparty to rate.', 400, 'NO_RATEE');
    }

    let inserted;
    try {
      const { rows: ratedRows } = await client.query(
        `INSERT INTO ratings (booking_id, rated_by, rated_user, score, comment)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [booking.id, req.user.id, ratedUserId, score, comment || null]
      );
      inserted = ratedRows[0];
    } catch (err) {
      if (err.code === '23505') {
        // UNIQUE(booking_id, rated_by)
        throw new AppError('You have already rated this booking.', 409, 'ALREADY_RATED');
      }
      throw err;
    }

    // Keep the mover's aggregate in sync. Only meaningful when the counterparty
    // is a mover, but if a customer_rating ever exists this stays correct.
    if (booking.mover_id) {
      await client.query(
        `UPDATE mover_profiles
         SET rating_avg = (
           SELECT COALESCE(AVG(score), 0) FROM ratings WHERE rated_user = $1
         ),
         rating_count = (
           SELECT COUNT(*) FROM ratings WHERE rated_user = $1
         )
         WHERE user_id = $1`,
        [booking.mover_id]
      );
    }

    return ratedRows;
  });

  res.status(201).json({ rating: serializeRating(rows[0]) });
});

const getMyRating = asyncHandler(async (req, res) => {
  const { rows } = await withTransaction(async (client) => {
    const { rows: bookingRows } = await client.query(`SELECT * FROM bookings WHERE id = $1`, [req.params.bookingId]);
    const booking = bookingRows[0];
    if (!booking) throw new AppError('Booking not found.', 404, 'NOT_FOUND');
    await assertCanRate(booking, req.user);

    const { rows: ratingRows } = await client.query(
      `SELECT * FROM ratings WHERE booking_id = $1 AND rated_by = $2`,
      [booking.id, req.user.id]
    );
    return ratingRows;
  });

  res.json({ rating: rows[0] ? serializeRating(rows[0]) : null });
});

function serializeRating(r) {
  return {
    id: r.id,
    bookingId: r.booking_id,
    ratedBy: r.rated_by,
    ratedUser: r.rated_user,
    score: Number(r.score),
    comment: r.comment,
    createdAt: r.created_at,
  };
}

module.exports = { submitRating, getMyRating };

