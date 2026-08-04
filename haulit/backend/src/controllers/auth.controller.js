const { query, withTransaction } = require('../config/db');
const { asyncHandler } = require('../utils/helpers');
const { AppError } = require('../middleware/error.middleware');
const authService = require('../services/auth.service');

function toSafeUser(user, moverProfile) {
  return {
    id: user.id,
    role: user.role,
    fullName: user.full_name,
    email: user.email,
    phone: user.phone,
    createdAt: user.created_at,
    moverProfile: moverProfile
      ? {
          vehicleType: moverProfile.vehicle_type,
          vehiclePlate: moverProfile.vehicle_plate,
          verificationStatus: moverProfile.verification_status,
          isAvailable: moverProfile.is_available,
          ratingAvg: Number(moverProfile.rating_avg),
          ratingCount: moverProfile.rating_count,
        }
      : null,
  };
}

const register = asyncHandler(async (req, res) => {
  const { fullName, email, phone, password, role, vehicleType, vehiclePlate, nationalIdNumber } = req.body;

  if (!fullName || !phone || !password || !role) {
    throw new AppError('fullName, phone, password and role are required.', 422, 'VALIDATION_ERROR');
  }
  if (!['customer', 'mover'].includes(role)) {
    throw new AppError('role must be "customer" or "mover".', 422, 'VALIDATION_ERROR'); // admin accounts are never self-service
  }
  if (password.length < 8) {
    throw new AppError('Password must be at least 8 characters.', 422, 'VALIDATION_ERROR');
  }
  if (role === 'mover' && (!vehicleType || !vehiclePlate || !nationalIdNumber)) {
    throw new AppError('Movers must provide vehicleType, vehiclePlate and nationalIdNumber.', 422, 'VALIDATION_ERROR');
  }

  const passwordHash = await authService.hashPassword(password);

  const { user, moverProfile } = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO users (role, full_name, email, phone, password_hash)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [role, fullName, email || null, phone, passwordHash]
    );
    const newUser = rows[0];

    let profile = null;
    if (role === 'mover') {
      const { rows: profileRows } = await client.query(
        `INSERT INTO mover_profiles (user_id, vehicle_type, vehicle_plate, national_id_number)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [newUser.id, vehicleType, vehiclePlate, nationalIdNumber]
      );
      profile = profileRows[0];
    }
    return { user: newUser, moverProfile: profile };
  });

  const token = authService.signToken(user);
  authService.setSessionCookie(res, token);
  res.status(201).json({ user: toSafeUser(user, moverProfile) });
});

// A bcrypt hash of an unguessed, unused value — compared against when no
// account matches, purely so a login attempt against a nonexistent account
// takes the same amount of time as one against a real account. Without
// this, the missing bcrypt.compare() call makes "unknown identifier"
// responses measurably faster than "wrong password" ones, which lets an
// attacker enumerate registered phone numbers/emails by timing alone.
const DUMMY_HASH = '$2b$10$C6UzMDM.H6dfI/f/IKcEeOWr5lLnJ4L9V5wPfLGmz6bE4Zh8b8L1a';

const login = asyncHandler(async (req, res) => {
  const { identifier, password } = req.body; // identifier = phone or email

  if (!identifier || !password) {
    throw new AppError('identifier and password are required.', 422, 'VALIDATION_ERROR');
  }

  const { rows } = await query(`SELECT * FROM users WHERE phone = $1 OR email = $1`, [identifier]);
  const user = rows[0];

  const valid = await authService.comparePassword(password, user?.password_hash || DUMMY_HASH);
  if (!user || !user.is_active || !valid) {
    throw new AppError('Invalid credentials.', 401, 'INVALID_CREDENTIALS'); // deliberately vague — don't reveal which field was wrong
  }

  let moverProfile = null;
  if (user.role === 'mover') {
    const { rows: profileRows } = await query(`SELECT * FROM mover_profiles WHERE user_id = $1`, [user.id]);
    moverProfile = profileRows[0] || null;
  }

  const token = authService.signToken(user);
  authService.setSessionCookie(res, token);
  res.json({ user: toSafeUser(user, moverProfile) });
});

const logout = asyncHandler(async (req, res) => {
  authService.clearSessionCookie(res);
  res.json({ ok: true });
});

const me = asyncHandler(async (req, res) => {
  const { rows } = await query(`SELECT * FROM users WHERE id = $1`, [req.user.id]);
  const user = rows[0];
  if (!user) throw new AppError('User not found.', 404, 'NOT_FOUND');

  let moverProfile = null;
  if (user.role === 'mover') {
    const { rows: profileRows } = await query(`SELECT * FROM mover_profiles WHERE user_id = $1`, [user.id]);
    moverProfile = profileRows[0] || null;
  }

  res.json({ user: toSafeUser(user, moverProfile) });
});

module.exports = { register, login, logout, me };
