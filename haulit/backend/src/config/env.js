// Loads and validates environment variables once, at boot, so a missing
// secret fails loudly on startup instead of silently misbehaving mid-request.
require('dotenv').config();

const required = ['DATABASE_URL', 'JWT_SECRET'];
const missing = required.filter((key) => !process.env[key]);

if (missing.length && process.env.NODE_ENV !== 'test') {
  // eslint-disable-next-line no-console
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  console.error('Copy backend/.env.example to backend/.env and fill these in.');
  process.exit(1);
}

const defaultCors = ['http://localhost:5173', 'http://127.0.0.1:5173'];

const corsOrigin = process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : defaultCors;

module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cookieName: process.env.COOKIE_NAME || 'haulit_session',
  cookieMaxAgeMs: 7 * 24 * 60 * 60 * 1000, // 7 days — keep in sync with jwtExpiresIn
  corsOrigin,

  mpesa: {
    env: process.env.MPESA_ENV || 'sandbox',
    baseUrl:
      process.env.MPESA_ENV === 'production'
        ? 'https://api.safaricom.co.ke'
        : 'https://sandbox.safaricom.co.ke',
    consumerKey: process.env.MPESA_CONSUMER_KEY,
    consumerSecret: process.env.MPESA_CONSUMER_SECRET,
    shortcode: process.env.MPESA_SHORTCODE,
    passkey: process.env.MPESA_PASSKEY,
    callbackUrl: process.env.MPESA_CALLBACK_URL,
  },

  pricing: {
    baseFare: Number(process.env.PRICING_BASE_FARE || 300),
    perKmRate: Number(process.env.PRICING_PER_KM || 50),
    twoPersonSurcharge: Number(process.env.PRICING_TWO_PERSON_SURCHARGE || 500),
    itemBaseRates: { small: 200, medium: 500, large: 1000, appliance: 1500, fragile: 700 },
  },

  escrow: {
    autoReleaseHours: Number(process.env.ESCROW_AUTO_RELEASE_HOURS || 24),
  },

  tracking: {
    staleAfterMs: Number(process.env.TRACKING_STALE_AFTER_MS || 120000), // 2 min — "offline mover" placeholder threshold
  },
};
