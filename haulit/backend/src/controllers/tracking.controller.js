const { query } = require('../config/db');
const { asyncHandler } = require('../utils/helpers');
const { AppError } = require('../middleware/error.middleware');
const { emitToBooking } = require('../sockets');
const env = require('../config/env');

const ACTIVE_STATUSES = ['accepted', 'en_route_to_pickup', 'arrived_at_pickup', 'loaded', 'in_transit', 'arrived_at_dropoff'];

const postPing = asyncHandler(async (req, res) => {
  const { lat, lng, speedKmh, heading } = req.body;
  if (lat == null || lng == null) throw new AppError('lat and lng are required.', 422, 'VALIDATION_ERROR');

  const { rows } = await query(`SELECT * FROM bookings WHERE id = $1`, [req.params.bookingId]);
  const booking = rows[0];
  if (!booking) throw new AppError('Booking not found.', 404, 'NOT_FOUND');
  if (booking.mover_id !== req.user.id) {
    throw new AppError('Only the assigned mover can send location updates.', 403, 'FORBIDDEN');
  }
  if (!ACTIVE_STATUSES.includes(booking.status)) {
    throw new AppError('This booking is not currently active.', 409, 'BOOKING_NOT_ACTIVE');
  }

  const { rows: pingRows } = await query(
    `INSERT INTO tracking_pings (booking_id, mover_id, lat, lng, speed_kmh, heading)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [booking.id, req.user.id, lat, lng, speedKmh || null, heading || null]
  );
  const ping = pingRows[0];

  emitToBooking(booking.id, 'location:update', {
    lat: Number(ping.lat),
    lng: Number(ping.lng),
    recordedAt: ping.recorded_at,
  });

  res.status(201).json({ ok: true });
});

const getLatest = asyncHandler(async (req, res) => {
  const { rows: bookingRows } = await query(`SELECT * FROM bookings WHERE id = $1`, [req.params.bookingId]);
  const booking = bookingRows[0];
  if (!booking) throw new AppError('Booking not found.', 404, 'NOT_FOUND');
  if (booking.customer_id !== req.user.id && booking.mover_id !== req.user.id && req.user.role !== 'admin') {
    throw new AppError('Not your booking.', 403, 'FORBIDDEN');
  }

  const { rows } = await query(`SELECT * FROM tracking_pings WHERE booking_id = $1 ORDER BY recorded_at DESC LIMIT 1`, [
    booking.id,
  ]);
  const ping = rows[0];
  if (!ping) return res.json({ ping: null, isLive: false });

  // "Offline mover" placeholder (open product decision #2): a ping older than
  // env.tracking.staleAfterMs is reported as not-live instead of silently
  // shown as current. Swap the threshold/behavior once the real design lands.
  const isLive = Date.now() - new Date(ping.recorded_at).getTime() < env.tracking.staleAfterMs;

  res.json({
    ping: { lat: Number(ping.lat), lng: Number(ping.lng), recordedAt: ping.recorded_at },
    isLive,
  });
});

module.exports = { postPing, getLatest };
