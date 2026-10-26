# HaulIt — Foundational Build

A two-sided moving marketplace for Kenya ("Uber for moving"): customers book verified movers for furniture and heavy-item transport, pay via M-Pesa into escrow, and track the job live on a map until delivery is confirmed.

This document covers what's in this build, how it maps to the project's planning documents, and how to run it. It is **not** a transcription of CAMPIO's existing Technical Implementation Plan, Sprint Plan, or PostgreSQL schema — those documents weren't available verbatim during this build, only their summary. Everything here is a fresh, working implementation designed to be *consistent* with that plan's architecture (booking state machine, escrow ledger, M-Pesa integration, cybersecurity controls). Reconcile field names against the original documents if they differ.

---

## 1. What's included

| Sector | Status | Where |
|---|---|---|
| **Orders** (booking lifecycle) | Full CRUD, multi-item support, explicit state machine, race-safe accept | `backend/src/controllers/bookings.controller.js`, `services/booking-state-machine.js` |
| **Payments** (M-Pesa) | STK Push initiation + callback handling, idempotent, webhook-spoof guarded | `backend/src/services/mpesa.service.js`, `controllers/payments.controller.js` |
| **Escrow** | Append-only ledger (hold/release/refund), server-triggered only, hourly auto-release safety net | `backend/src/services/escrow.service.js`, `jobs/escrow-auto-release.job.js` |
| **Transit monitoring** | Location ping ingestion, Socket.IO live push per booking, staleness detection | `backend/src/controllers/tracking.controller.js`, `sockets/index.js` |
| **Mapping** | Pickup/drop-off picker with OSM search, live tracking map | `frontend/src/components/map/` (Leaflet + OpenStreetMap — no API key, no cost) |
| **Responsive frontend** | Mobile bottom-nav / desktop sidebar, route-based code splitting | `frontend/src/components/layout/ResponsiveShell.jsx`, `App.jsx` |

This was built and tested end-to-end against a real Postgres instance with live HTTP traffic (register → book → accept → full status walk → simulated M-Pesa hold → confirm delivery → escrow release; plus cancellation refunds, IDOR checks, and unauthenticated-access checks). See §6 for what that testing covered and what it couldn't (Safaricom's real sandbox wasn't reachable from the build environment).

---

## 2. Architecture

```
haulit/
├── docker-compose.yml       # local Postgres
├── backend/                 # Node.js + Express + PostgreSQL
│   └── src/
│       ├── config/          # env validation, DB pool + transaction helper
│       ├── db/               # schema.sql, seed.sql, migrate.js
│       ├── middleware/       # auth (JWT/cookie), RBAC, validation, error handling
│       ├── services/         # pricing, escrow ledger, M-Pesa, state machine, auth
│       ├── controllers/      # request handlers per resource
│       ├── routes/           # Express routers, mounted under /api
│       ├── sockets/          # Socket.IO server + per-booking rooms
│       └── jobs/             # escrow auto-release cron
└── frontend/                 # React 19 + Vite + Tailwind v4
    └── src/
        ├── api/               # axios client, socket.io client
        ├── store/             # Zustand auth store
        ├── hooks/             # geolocation ping, booking socket subscription
        ├── components/        # layout shell, map, booking widgets, UI primitives
        └── pages/              # customer/ and mover/ route screens
```

**Stack choices and why:**
- **Node/Express + PostgreSQL** — matches the tools already in use (per prior planning), fast to iterate on within a 16-week timeline.
- **React + Vite + Tailwind v4** — small, fast production bundles; route-based code splitting (`React.lazy`) means Leaflet's ~50KB gzipped only loads on pages that use a map, not on first paint.
- **Leaflet + OpenStreetMap** instead of Google Maps/Mapbox — zero API cost, no key management, fits the budget-constrained context. Trade-off: no real road-routing/ETA (the tracking map draws a straight guide line, not a routed path) and Nominatim's search has fair-use rate limits — both solvable later with a paid geocoder if volume justifies it.
- **Socket.IO** for tracking, not polling — pushes updates instead of the client repeatedly asking, which matters on the low-connectivity mobile networks this app targets.
- **httpOnly cookie sessions**, not localStorage — the token is never readable by JavaScript, which is the main practical defense against XSS-based session theft.

---

## 3. Open product decisions — placeholder defaults in this build

Three decisions were flagged as unresolved in the project's planning docs. Rather than block on them, this build implements clearly-marked, swappable defaults:

| Decision | Placeholder in this build | Where to change it |
|---|---|---|
| **Cancellation policy** | 0% fee before a mover accepts, 20% fee after acceptance but before pickup, 100% (no refund) once loading has started | `cancellationOutcome()` in `bookings.controller.js` — single function, everything else reads its output |
| **Offline mover handling** | A location ping older than 2 minutes (`TRACKING_STALE_AFTER_MS`) is reported as "signal lost" rather than shown as current | `tracking.controller.js` `getLatest`, surfaced in `LiveTrackingMap.jsx` |
| **Multi-item pricing** | Schema fully supports multiple items per booking now; pricing is a simple additive sum per item (no bundling discount) | `booking_items` table in `schema.sql`; `pricing.service.js` |

---

## 4. Security measures

**Carried over from the project's existing risk review:**
- **Escrow manipulation**: no route accepts "release" or "refund" as a client-supplied action — both are only ever called from server-side state-machine transitions (`confirmDelivery`, `cancelBooking`) or the auto-release cron. The ledger is append-only.
- **IDOR**: every booking read/write checks `customer_id`/`mover_id` ownership before proceeding (`assertOwnership()` in the REST layer, an equivalent check before a socket joins a booking's room).
- **Webhook spoofing**: the M-Pesa callback only acts on a `CheckoutRequestID` the backend itself generated, is idempotent against replays, and stores the raw payload for audit either way.
- **RBAC**: customer/mover/admin roles enforced per route; movers must be `verified` before they can accept a job.

**Added in a dedicated hardening pass** (found by reviewing the code specifically for this, not just re-describing what was already there — each of these was a real gap, not a hypothetical one):
- **JWT algorithm confusion**: token verification now pins `algorithms: ['HS256']` explicitly (`auth.middleware.js`, `sockets/index.js`). Without this, a token crafted with a different algorithm could otherwise be accepted.
- **Double-charge / double-escrow-hold**: nothing previously stopped a double-tap on "Pay" from firing two STK pushes for the same booking, each of which could independently pass the callback handler's (correctly) per-payment-row idempotency check and both call `holdFunds`. Fixed at two layers: an application check in `initiatePayment`, and — because a check-then-act application guard alone has a race window — a partial unique index (`idx_payments_one_pending_per_booking`) that makes a second concurrent row fail outright at the database level. Verified both layers actually fire.
- **Login timing side-channel**: a login attempt against a nonexistent phone/email used to return faster than one against a real account (no `bcrypt.compare()` call to pay for), which lets an attacker enumerate registered accounts by response time. Fixed by always comparing against a dummy hash when no account matches, so both paths cost the same.
- **`trust proxy`**: now set explicitly. Without it, once this sits behind any reverse proxy or load balancer (which it will, in any real deployment), `express-rate-limit` sees the proxy's IP for every request — meaning all users would share one rate-limit bucket instead of being limited individually.

**Also in place:** rate limiting on auth and general API traffic, Helmet security headers, parameterized SQL throughout (no string-built queries anywhere), bcrypt password hashing, httpOnly/sameSite=lax session cookies (the `sameSite=lax` setting is itself a CSRF defense — a cross-site page cannot make a cookie-carrying POST/PATCH request to this API, only same-site requests carry the cookie).

**Still worth doing before production**: a dependency-scanning step in CI (this build's `npm audit` is clean on both sides as of today, but that changes); moving M-Pesa consumer secret/passkey to a proper secrets manager rather than `.env` once there's real infrastructure to put one in; enforcing HTTPS + HSTS at the load balancer (the app trusts `NODE_ENV=production` to require `secure` cookies, but TLS termination itself is an infra concern, not application code).

---

## 5. Running it locally

```bash
# 1. Database
docker compose up -d          # starts Postgres on localhost:5432

# 2. Backend
cd backend
cp .env.example .env          # fill in JWT_SECRET at minimum; M-Pesa keys for payment testing
npm install
npm run db:migrate            # applies schema.sql
npm run db:seed               # optional: one demo customer + one verified demo mover
npm run dev                   # http://localhost:4000

# 3. Frontend
cd frontend
cp .env.example .env
npm install
npm run dev                   # http://localhost:5173

If you access the frontend at `http://127.0.0.1:5173` instead of `http://localhost:5173`, set `CORS_ORIGIN` in `backend/.env` to include both origins.

If the frontend is served directly from the backend in production, the app uses same-origin API and socket URLs by default, so no `VITE_API_BASE_URL` or `VITE_SOCKET_URL` override is required.
If you do need to run the frontend separately, uncomment and set those variables in `.env`.
```

Demo login (after seeding): mover `254712000002` / `Password123!` (pre-verified, so it can accept jobs immediately).

M-Pesa sandbox credentials come from https://developer.safaricom.co.ke. The callback URL must be a publicly reachable HTTPS address — Safaricom cannot call back to `localhost`, so local testing needs a tunnel (ngrok or similar).

---

## 6. What was validated, and what wasn't

Validated against a live Postgres instance and real HTTP/Socket.IO traffic: registration, login, booking creation and pricing math, the full 9-state booking lifecycle, mover accept with a race-condition guard, tracking pings and live retrieval, escrow hold via a simulated M-Pesa callback (including idempotency and an unknown-`CheckoutRequestID` spoof case), escrow release on delivery confirmation, escrow refund on cancellation, 401/403 access control, and — from the dedicated security pass — that a wrong password and a nonexistent account now return identical responses, and that the duplicate-payment guard rejects a second concurrent payment attempt at both the application layer and the database layer. Two real bugs were found and fixed this way: a stale `paymentStatus` in two API responses (the database was always correct, the response briefly wasn't), and the double-charge risk described in §4.

**Not validated**: a live round-trip against Safaricom's actual sandbox — the build environment's network doesn't reach `sandbox.safaricom.co.ke`. The request is confirmed to be correctly formed (right endpoint, correct credential encoding); the first real payment test should happen against your own Safaricom sandbox app.

**Not built in this pass** (reasonable next-sprint scope): automated test suite, actual money movement for payouts/refunds (the ledger is real; moving M-Pesa funds back out requires Safaricom's B2C API and mover payout verification — a separate integration), admin dashboard for dispute resolution and mover verification, SMS/email notifications, full offline/PWA support (a manifest.json is in place as groundwork), Swahili localization.
