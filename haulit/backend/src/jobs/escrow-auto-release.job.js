const cron = require('node-cron');
const { query, withTransaction } = require('../config/db');
const escrowService = require('../services/escrow.service');
const { emitToBooking } = require('../sockets');
const logger = require('../utils/logger');
const env = require('../config/env');

/**
 * Runs hourly. confirmDelivery() releases escrow immediately in the normal
 * path — this job is the safety net for anything that reached 'completed'
 * without a clean release, and it's also where the dispute window is
 * actually enforced: a booking with an OPEN dispute is excluded from the
 * candidate set entirely, so disputing before this job runs reliably
 * prevents an auto-release.
 */
function start() {
  cron.schedule('0 * * * *', async () => {
    try {
      const released = await runOnce();
      if (released.length) logger.info(`Auto-released escrow for ${released.length} booking(s)`);
    } catch (err) {
      logger.error('Escrow auto-release job failed', err.message);
    }
  });
  logger.info('Escrow auto-release job scheduled (hourly)');
}

async function runOnce() {
  const { rows: candidates } = await query(
    `SELECT b.id FROM bookings b
     JOIN LATERAL (
       SELECT created_at FROM booking_status_history
       WHERE booking_id = b.id AND to_status = 'completed'
       ORDER BY created_at DESC LIMIT 1
     ) completed_at ON true
     WHERE b.status = 'completed'
       AND b.payment_status = 'held'
       AND completed_at.created_at < now() - ($1 || ' hours')::interval
       AND NOT EXISTS (SELECT 1 FROM disputes d WHERE d.booking_id = b.id AND d.status = 'open')`,
    [env.escrow.autoReleaseHours]
  );

  for (const { id } of candidates) {
    await withTransaction((client) =>
      escrowService.releaseFunds(client, { bookingId: id, note: 'Auto-released after dispute window elapsed' })
    );
    emitToBooking(id, 'payment:update', { status: 'released' });
  }

  return candidates;
}

module.exports = { start, runOnce };
