const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

const SALT_ROUNDS = 10;

async function hashPassword(plain) {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

async function comparePassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn, algorithm: 'HS256' });
}

/** Sets the session cookie on the response. Centralized so every login path (register/login) sets identical flags. */
function setSessionCookie(res, token) {
  res.cookie(env.cookieName, token, {
    httpOnly: true, // not readable by JS — the main XSS mitigation for auth tokens
    secure: env.nodeEnv === 'production', // requires HTTPS in prod; allow plain http in local dev
    sameSite: 'lax', // frontend/API on different ports (dev) or subdomains (prod) are same-SITE, so 'lax' still sends it
    maxAge: env.cookieMaxAgeMs,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(env.cookieName, { path: '/' });
}

module.exports = { hashPassword, comparePassword, signToken, setSessionCookie, clearSessionCookie };
