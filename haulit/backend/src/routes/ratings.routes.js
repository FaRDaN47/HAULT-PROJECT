const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const ratingsController = require('../controllers/ratings.controller');

const router = express.Router();
router.use(requireAuth);

router.post('/:bookingId', ratingsController.submitRating);
router.get('/:bookingId', ratingsController.getMyRating);

module.exports = router;
