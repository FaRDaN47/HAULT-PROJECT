const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const env = require('./config/env');
const routes = require('./routes');
const { errorHandler, notFoundHandler } = require('./middleware/error.middleware');

const app = express();
const isProduction = env.nodeEnv === 'production';
const frontendDist = path.resolve(__dirname, '../../frontend/dist');

// Required once this sits behind any reverse proxy/load balancer (nginx,
// Render, Railway, an ALB, ...) — without it, express-rate-limit sees the
// proxy's IP for every request (so all users share one rate-limit bucket)
// and `secure` cookie detection can misfire. Only trust the first hop.
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        connectSrc: ["'self'", 'http://localhost:4000', 'http://127.0.0.1:4000'],
      },
    },
  })
);
app.use(cors({ origin: env.corsOrigin, credentials: true })); // credentials:true + explicit origin (never '*') — required for the httpOnly cookie to work cross-port/cross-subdomain
app.use(compression()); // shrinks JSON payloads — meaningful on the low-connectivity mobile networks this app targets
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));

if (!isProduction) {
  app.get('/', (req, res) => {
    res.json({ ok: true, service: 'haulit-api', environment: env.nodeEnv, time: new Date().toISOString() });
  });
}

// General API rate limit; auth routes layer a tighter one on top (see auth.routes.js).
const generalLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false });
app.use('/api', generalLimiter);

app.use('/api', routes);

if (isProduction) {
  app.use(express.static(frontendDist));

  // Fallback handler: serve React's index.html for any non-API request.
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

app.use(notFoundHandler);
app.use(errorHandler); // must be last — Express identifies error middleware by its 4-arg signature

module.exports = app;
