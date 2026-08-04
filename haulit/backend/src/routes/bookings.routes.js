const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/rbac.middleware');
const bookingsController = require('../controllers/bookings.controller');

const router = express.Router();

router.use(requireAuth);

router.post('/', requireRole('customer'), bookingsController.createBooking);
router.get('/available', requireRole('mover'), bookingsController.listAvailable);
router.get('/mine', bookingsController.listMine);
router.get('/:id', bookingsController.getById);
router.post('/:id/accept', requireRole('mover'), bookingsController.acceptBooking);
router.patch('/:id/status', requireRole('mover'), bookingsController.advanceStatus);
router.post('/:id/confirm-delivery', requireRole('customer'), bookingsController.confirmDelivery);
router.post('/:id/cancel', bookingsController.cancelBooking);
router.post('/:id/dispute', bookingsController.raiseDispute);

module.exports = router;
