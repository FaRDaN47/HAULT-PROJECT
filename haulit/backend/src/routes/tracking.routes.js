const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/rbac.middleware');
const trackingController = require('../controllers/tracking.controller');

const router = express.Router();
router.use(requireAuth);

router.post('/:bookingId/ping', requireRole('mover'), trackingController.postPing);
router.get('/:bookingId/latest', trackingController.getLatest);

module.exports = router;
