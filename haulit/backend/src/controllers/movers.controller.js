const { query } = require('../config/db');
const { asyncHandler } = require('../utils/helpers');
const { AppError } = require('../middleware/error.middleware');

function serialize(p) {
  return {
    vehicleType: p.vehicle_type,
    vehiclePlate: p.vehicle_plate,
    verificationStatus: p.verification_status,
    isAvailable: p.is_available,
    ratingAvg: Number(p.rating_avg),
    ratingCount: p.rating_count,
  };
}

const getMyProfile = asyncHandler(async (req, res) => {
  const { rows } = await query(`SELECT * FROM mover_profiles WHERE user_id = $1`, [req.user.id]);
  if (!rows[0]) throw new AppError('Mover profile not found.', 404, 'NOT_FOUND');
  res.json({ profile: serialize(rows[0]) });
});

const setAvailability = asyncHandler(async (req, res) => {
  const { isAvailable } = req.body;
  const { rows } = await query(`UPDATE mover_profiles SET is_available = $1 WHERE user_id = $2 RETURNING *`, [
    Boolean(isAvailable),
    req.user.id,
  ]);
  if (!rows[0]) throw new AppError('Mover profile not found.', 404, 'NOT_FOUND');
  res.json({ profile: serialize(rows[0]) });
});

module.exports = { getMyProfile, setAvailability };
