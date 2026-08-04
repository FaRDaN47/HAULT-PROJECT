const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const cookie = require('cookie');
const env = require('../config/env');
const { query } = require('../config/db');
const logger = require('../utils/logger');

let io = null;

/**
 * Auth here mirrors middleware/auth.middleware.js but reads the cookie out
 * of the raw handshake header instead of req.cookies (Socket.IO's handshake
 * isn't a normal Express request, so cookie-parser doesn't run on it).
 */
function init(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.corsOrigin, credentials: true },
  });

  io.use((socket, next) => {
    try {
      const parsed = cookie.parse(socket.handshake.headers.cookie || '');
      const token = parsed[env.cookieName];
      if (!token) return next(new Error('Unauthenticated'));
      const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
      socket.user = { id: payload.sub, role: payload.role };
      return next();
    } catch (err) {
      return next(new Error('Unauthenticated'));
    }
  });

  io.on('connection', (socket) => {
    // A socket only receives events for bookings it explicitly joins, and
    // joining requires an ownership check — this is the same IDOR guard as
    // the REST layer, just applied to room membership instead of a query.
    socket.on('join-booking', async (bookingId) => {
      try {
        const { rows } = await query(`SELECT customer_id, mover_id FROM bookings WHERE id = $1`, [bookingId]);
        const booking = rows[0];
        if (!booking) return;
        const authorized =
          socket.user.role === 'admin' || booking.customer_id === socket.user.id || booking.mover_id === socket.user.id;
        if (!authorized) return; // silently ignore rather than confirming the booking exists to an unauthorized socket
        socket.join(`booking:${bookingId}`);
        socket.emit('joined-booking', { bookingId });
      } catch (err) {
        logger.error('join-booking failed', err.message);
      }
    });

    socket.on('leave-booking', (bookingId) => socket.leave(`booking:${bookingId}`));
  });

  logger.info('Socket.IO initialized');
  return io;
}

/** Used by controllers to push events after a DB write. No-ops safely if sockets haven't been initialized (e.g. in tests). */
function emitToBooking(bookingId, event, payload) {
  if (!io) return;
  io.to(`booking:${bookingId}`).emit(event, payload);
}

module.exports = { init, emitToBooking };
