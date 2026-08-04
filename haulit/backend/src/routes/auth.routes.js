const express = require('express');
const { body } = require('express-validator');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/auth.controller');
const { handleValidation } = require('../middleware/validate.middleware');
const { requireAuth } = require('../middleware/auth.middleware');

const router = express.Router();

// Auth endpoints get a tighter limit than the general API — they're the
// most attractive target for credential-stuffing / brute force.
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false });

router.post(
  '/register',
  authLimiter,
  [
    body('fullName').trim().notEmpty().withMessage('is required'),
    body('phone').trim().notEmpty().withMessage('is required'),
    body('password').isLength({ min: 8 }).withMessage('must be at least 8 characters'),
    body('role').isIn(['customer', 'mover']).withMessage('must be "customer" or "mover"'),
  ],
  handleValidation,
  authController.register
);

router.post(
  '/login',
  authLimiter,
  [body('identifier').trim().notEmpty().withMessage('is required'), body('password').notEmpty().withMessage('is required')],
  handleValidation,
  authController.login
);

router.post('/logout', authController.logout);
router.get('/me', requireAuth, authController.me);

module.exports = router;
