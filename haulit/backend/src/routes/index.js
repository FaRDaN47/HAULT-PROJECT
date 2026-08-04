const express = require('express');
const authRoutes = require('./auth.routes');
const bookingsRoutes = require('./bookings.routes');
const paymentsRoutes = require('./payments.routes');
const trackingRoutes = require('./tracking.routes');
const moversRoutes = require('./movers.routes');
const ratingsRoutes = require('./ratings.routes');
const adminRoutes = require('./admin.routes');

const router = express.Router();

router.get('/health', (req, res) => res.json({ ok: true, service: 'haulit-api', time: new Date().toISOString() }));

router.use('/auth', authRoutes);
router.use('/bookings', bookingsRoutes);
router.use('/payments', paymentsRoutes);
router.use('/tracking', trackingRoutes);
router.use('/movers', moversRoutes);
router.use('/ratings', ratingsRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
