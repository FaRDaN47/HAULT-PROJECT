const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { AppError } = require('./error.middleware');

/**
 * Reads the JWT from the httpOnly session cookie (never from a header —
 * this app has no need for bearer tokens, and cookies are not readable by
 * JS, which is the whole point against XSS-based token theft).
 * Attaches a minimal req.user = { id, role }. Controllers that need fresher
 * data (e.g. mover verification_status) re-fetch from the DB explicitly.
 */
function requireAuth(req, res, next) {
  const token = req.cookies?.[env.cookieName];
  if (!token) return next(new AppError('You must be logged in.', 401, 'UNAUTHENTICATED'));

  try {
    // algorithms is pinned explicitly — without it, a token crafted with a
    // different algorithm (e.g. "none", or RS256 misused against this HMAC
    // secret) could otherwise be accepted. This is the standard defense
    // against JWT algorithm-confusion attacks.
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    req.user = { id: payload.sub, role: payload.role };
    return next();
  } catch (err) {
    return next(new AppError('Your session has expired. Please log in again.', 401, 'INVALID_SESSION'));
  }
}

/** Same as requireAuth, but doesn't fail if there's no session — used on routes that behave differently for logged-in vs anonymous users. */
function attachUserIfPresent(req, res, next) {
  const token = req.cookies?.[env.cookieName];
  if (!token) return next();
  try {
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    req.user = { id: payload.sub, role: payload.role };
  } catch {
    // ignore invalid/expired token in optional-auth contexts
  }
  return next();
}

module.exports = { requireAuth, attachUserIfPresent };
