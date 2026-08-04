const { query, withTransaction } = require('../config/db');
const { asyncHandler } = require('../utils/helpers');
const { AppError } = require('../middleware/error.middleware');
const mpesaService = require('../services/mpesa.service');
const escrowService = require('../services/escrow.service');
const { emitToBooking } = require('../sockets');
const logger = require('../utils/logger');

const initiatePayment = asyncHandler(async (req, res) => {
  const { phoneNumber } = req.body;
  if (!phoneNumber) throw new AppError('phoneNumber is required.', 422, 'VALIDATION_ERROR');

  const { rows } = await query(`SELECT * FROM bookings WHERE id = $1`, [req.params.bookingId]);
  const booking = rows[0];
  if (!booking) throw new AppError('Booking not found.', 404, 'NOT_FOUND');
  if (booking.customer_id !== req.user.id) throw new AppError('Not your booking.', 403, 'FORBIDDEN');
  if (['held', 'released'].includes(booking.payment_status)) {
    throw new AppError('This booking has already been paid for.', 409, 'ALREADY_PAID');
  }

  // Prevents a double-tap (or a retried request) from firing two STK pushes
  // for the same booking — without this, two independent, individually
  // "legitimate" M-Pesa callbacks could each pass the callback handler's
  // idempotency check (which is scoped per-payment-row) and both call
  // holdFunds, double-holding the customer's money.
  const { rows: existingPending } = await query(
    `SELECT id FROM payments WHERE booking_id = $1 AND status = 'pending' ORDER BY created_at DESC LIMIT 1`,
    [booking.id]
  );
  if (existingPending[0]) {
    throw new AppError('A payment is already in progress for this booking. Check your phone for the M-Pesa prompt.', 409, 'PAYMENT_IN_PROGRESS');
  }

  const stkResponse = await mpesaService.initiateSTKPush({
    phoneNumber,
    amount: booking.estimated_fare,
    accountReference: booking.booking_code,
    transactionDesc: `HaulIt booking ${booking.booking_code}`,
  });

  await query(
    `INSERT INTO payments (booking_id, merchant_request_id, checkout_request_id, phone_number, amount, status)
     VALUES ($1,$2,$3,$4,$5,'pending')`,
    [
      booking.id,
      stkResponse.MerchantRequestID,
      stkResponse.CheckoutRequestID,
      mpesaService.normalizePhone(phoneNumber),
      booking.estimated_fare,
    ]
  );

  await query(`UPDATE bookings SET payment_status = 'pending' WHERE id = $1`, [booking.id]);

  res.status(202).json({
    message: stkResponse.CustomerMessage || 'Enter your M-Pesa PIN on your phone to complete payment.',
    checkoutRequestId: stkResponse.CheckoutRequestID,
  });
});

/**
 * Public webhook — Safaricom calls this directly, so there is no session
 * cookie to check. Trust is established a different way (this is the
 * webhook-spoofing mitigation from the security review):
 *   1. The payload must resolve to a CheckoutRequestID *we* generated
 *      (unknown IDs are logged and ack'd, never processed).
 *   2. That payment must still be 'pending' (idempotent against retries
 *      and against a replayed/duplicated callback).
 *   3. The raw callback is stored (raw_callback jsonb) for audit regardless
 *      of outcome.
 * Infra-level hardening (IP allowlisting the callback URL to Safaricom's
 * ranges at the load balancer) is a deployment task, not application code.
 */
const mpesaCallback = asyncHandler(async (req, res) => {
  let parsed;
  try {
    parsed = mpesaService.parseCallback(req.body);
  } catch (err) {
    logger.error('Unparseable M-Pesa callback', err.message);
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' }); // ack anyway — don't let Safaricom retry a malformed payload forever
  }

  const { rows } = await query(`SELECT * FROM payments WHERE checkout_request_id = $1`, [parsed.checkoutRequestId]);
  const payment = rows[0];

  if (!payment) {
    logger.warn('M-Pesa callback for unknown CheckoutRequestID', parsed.checkoutRequestId);
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }
  if (payment.status !== 'pending') {
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' }); // already processed — idempotent no-op
  }

  const success = parsed.resultCode === 0;

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE payments SET status = $1, result_code = $2, result_desc = $3, mpesa_receipt = $4, raw_callback = $5
       WHERE id = $6`,
      [
        success ? 'confirmed' : 'failed',
        parsed.resultCode,
        parsed.resultDesc,
        parsed.mpesaReceipt || null,
        JSON.stringify(req.body),
        payment.id,
      ]
    );

    if (success) {
      await escrowService.holdFunds(client, {
        bookingId: payment.booking_id,
        paymentId: payment.id,
        amount: payment.amount,
      });
    } else {
      await client.query(`UPDATE bookings SET payment_status = 'unpaid' WHERE id = $1`, [payment.booking_id]);
    }
  });

  emitToBooking(payment.booking_id, 'payment:update', { status: success ? 'confirmed' : 'failed' });
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

const getStatus = asyncHandler(async (req, res) => {
  const { rows: bookingRows } = await query(`SELECT * FROM bookings WHERE id = $1`, [req.params.bookingId]);
  const booking = bookingRows[0];
  if (!booking) throw new AppError('Booking not found.', 404, 'NOT_FOUND');
  if (booking.customer_id !== req.user.id && booking.mover_id !== req.user.id && req.user.role !== 'admin') {
    throw new AppError('Not your booking.', 403, 'FORBIDDEN');
  }

  const { rows } = await query(`SELECT * FROM payments WHERE booking_id = $1 ORDER BY created_at DESC LIMIT 1`, [booking.id]);
  res.json({
    payment: rows[0]
      ? { id: rows[0].id, status: rows[0].status, amount: Number(rows[0].amount), mpesaReceipt: rows[0].mpesa_receipt, createdAt: rows[0].created_at }
      : null,
    paymentStatus: booking.payment_status,
  });
});

module.exports = { initiatePayment, mpesaCallback, getStatus };
