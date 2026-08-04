const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireRole } = require('../middleware/rbac.middleware');
const adminController = require('../controllers/admin.controller');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

router.get('/dashboard', adminController.getDashboard);
router.patch('/movers/:userId/review', adminController.reviewMover);
router.get('/disputes', adminController.listDisputes);
router.patch('/disputes/:id/resolve', adminController.resolveDispute);

module.exports = router;
