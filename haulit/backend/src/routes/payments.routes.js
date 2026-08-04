const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/rbac.middleware');
const paymentsController = require('../controllers/payments.controller');

const router = express.Router();

// Public webhook — Safaricom calls this, so it sits before requireAuth.
// express.json({ type: () => true }) parses the body as JSON regardless of
// the Content-Type header, since Daraja doesn't always set it correctly.
router.post('/mpesa/callback', express.json({ type: () => true }), paymentsController.mpesaCallback);

router.use(requireAuth);
router.post('/:bookingId/initiate', requireRole('customer'), paymentsController.initiatePayment);
router.get('/:bookingId/status', paymentsController.getStatus);

module.exports = router;
