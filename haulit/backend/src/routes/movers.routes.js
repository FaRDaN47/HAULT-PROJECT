const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/rbac.middleware');
const moversController = require('../controllers/movers.controller');

const router = express.Router();
router.use(requireAuth, requireRole('mover'));

router.get('/me', moversController.getMyProfile);
router.patch('/me/availability', moversController.setAvailability);

module.exports = router;
