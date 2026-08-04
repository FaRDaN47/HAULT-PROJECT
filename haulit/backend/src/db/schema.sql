-- =====================================================================
-- HaulIt — Core schema
-- =====================================================================
-- Notes:
--  * This is a fresh, working schema built to match the domain described
--    in the project's planning docs (bookings, escrow, tracking, M-Pesa
--    payments). It is NOT introspected from CAMPIO's existing production
--    DDL — reconcile field names against that document if it differs.
--  * CHECK constraints are used instead of native ENUM types on purpose:
--    adding a new status value is an `ALTER TABLE ... DROP/ADD CONSTRAINT`,
--    not a schema migration that touches a type used elsewhere.
--  * Money columns use NUMERIC(12,2), never FLOAT — this is a payments
--    system, floating point rounding errors are not acceptable here.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto"; -- gen_random_uuid()

-- ---------------------------------------------------------------------
-- Users & mover profiles
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role            TEXT NOT NULL CHECK (role IN ('customer', 'mover', 'admin')),
  full_name       TEXT NOT NULL,
  email           TEXT UNIQUE,
  phone           TEXT UNIQUE NOT NULL, -- E.164-ish, e.g. 2547XXXXXXXX — primary identifier (M-Pesa is phone-first)
  password_hash   TEXT NOT NULL,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE mover_profiles (
  user_id             UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  vehicle_type        TEXT NOT NULL CHECK (vehicle_type IN ('pickup', 'box_truck', 'flatbed', 'van', 'motorbike')),
  vehicle_plate       TEXT NOT NULL,
  national_id_number  TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  is_available        BOOLEAN NOT NULL DEFAULT FALSE, -- mover must explicitly go "online" to receive jobs
  rating_avg          NUMERIC(3,2) NOT NULL DEFAULT 0,
  rating_count        INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Bookings (the "orders" sector) + line items (multi-item support)
-- ---------------------------------------------------------------------
-- Status lifecycle (see services/booking-state-machine.js for transitions):
--   requested -> accepted -> en_route_to_pickup -> arrived_at_pickup ->
--   loaded -> in_transit -> arrived_at_dropoff -> completed
--   (cancelled / disputed reachable from multiple states — see state machine)
CREATE TABLE bookings (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code       TEXT NOT NULL UNIQUE, -- short human-facing code, e.g. HL-7F3K2A
  customer_id        UUID NOT NULL REFERENCES users(id),
  mover_id           UUID REFERENCES users(id),
  status             TEXT NOT NULL DEFAULT 'requested' CHECK (status IN (
                        'requested', 'accepted', 'en_route_to_pickup', 'arrived_at_pickup',
                        'loaded', 'in_transit', 'arrived_at_dropoff', 'completed',
                        'cancelled', 'disputed'
                      )),
  pickup_address     TEXT NOT NULL,
  pickup_lat         DOUBLE PRECISION NOT NULL,
  pickup_lng         DOUBLE PRECISION NOT NULL,
  dropoff_address    TEXT NOT NULL,
  dropoff_lat        DOUBLE PRECISION NOT NULL,
  dropoff_lng        DOUBLE PRECISION NOT NULL,
  distance_km        NUMERIC(8,2) NOT NULL,
  scheduled_at       TIMESTAMPTZ, -- NULL = ASAP
  estimated_fare     NUMERIC(12,2) NOT NULL,
  final_fare         NUMERIC(12,2),
  payment_status     TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'pending', 'held', 'released', 'refunded', 'partially_refunded')),
  cancellation_fee   NUMERIC(12,2),
  cancellation_reason TEXT,
  cancelled_by       UUID REFERENCES users(id),
  notes              TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_bookings_customer ON bookings(customer_id);
CREATE INDEX idx_bookings_mover ON bookings(mover_id);
CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_bookings_available ON bookings(status, created_at) WHERE mover_id IS NULL AND status = 'requested';

-- Multi-item support: a booking is one job, made up of N items.
-- (Open product decision #3 — schema supports it now; per-item pricing
-- nuance, e.g. bundling discounts, is still a placeholder — see pricing.service.js)
CREATE TABLE booking_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id          UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  category            TEXT NOT NULL CHECK (category IN ('small', 'medium', 'large', 'appliance', 'fragile')),
  description         TEXT NOT NULL,
  quantity            INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  requires_two_person BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_booking_items_booking ON booking_items(booking_id);

-- Full audit trail of every status transition (who / when / why)
CREATE TABLE booking_status_history (
  id           BIGSERIAL PRIMARY KEY,
  booking_id   UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  from_status  TEXT,
  to_status    TEXT NOT NULL,
  changed_by   UUID REFERENCES users(id),
  note         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_status_history_booking ON booking_status_history(booking_id, created_at);

-- ---------------------------------------------------------------------
-- Payments (M-Pesa)
-- ---------------------------------------------------------------------
CREATE TABLE payments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id          UUID NOT NULL REFERENCES bookings(id),
  provider            TEXT NOT NULL DEFAULT 'mpesa',
  merchant_request_id TEXT,
  checkout_request_id TEXT UNIQUE, -- Daraja's idempotency key for the STK push request
  phone_number        TEXT NOT NULL,
  amount              NUMERIC(12,2) NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'failed', 'cancelled')),
  result_code         INTEGER,
  result_desc         TEXT,
  mpesa_receipt       TEXT,
  raw_callback        JSONB,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_payments_booking ON payments(booking_id);

-- Backstop for the duplicate-payment-initiation guard in payments.controller.js:
-- an application-level check has a narrow race window (two near-simultaneous
-- requests can both pass the check before either row exists); this constraint
-- makes a second concurrent INSERT fail outright instead of silently
-- succeeding, closing that window at the only layer that actually can.
CREATE UNIQUE INDEX idx_payments_one_pending_per_booking ON payments(booking_id) WHERE status = 'pending';

-- ---------------------------------------------------------------------
-- Escrow ledger (append-only — never UPDATE a row, only INSERT)
-- ---------------------------------------------------------------------
-- This is the control that prevents escrow manipulation: nothing writes
-- here except escrow.service.js, which is only ever called from server-side
-- state-machine transitions (never directly from a client-supplied field).
CREATE TABLE escrow_transactions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  UUID NOT NULL REFERENCES bookings(id),
  payment_id  UUID REFERENCES payments(id),
  type        TEXT NOT NULL CHECK (type IN ('hold', 'release', 'refund', 'adjustment')),
  amount      NUMERIC(12,2) NOT NULL,
  status      TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed')),
  note        TEXT,
  created_by  UUID REFERENCES users(id), -- NULL = system-triggered (e.g. auto-release job)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_escrow_booking ON escrow_transactions(booking_id);

-- ---------------------------------------------------------------------
-- Transit monitoring (live location pings from the mover's device)
-- ---------------------------------------------------------------------
CREATE TABLE tracking_pings (
  id           BIGSERIAL PRIMARY KEY,
  booking_id   UUID NOT NULL REFERENCES bookings(id),
  mover_id     UUID NOT NULL REFERENCES users(id),
  lat          DOUBLE PRECISION NOT NULL,
  lng          DOUBLE PRECISION NOT NULL,
  speed_kmh    NUMERIC(5,2),
  heading      NUMERIC(5,2),
  recorded_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Fetching "most recent ping for booking X" is the hottest query on this
-- table by far — index supports it directly (DESC so LIMIT 1 is instant).
CREATE INDEX idx_tracking_booking_recent ON tracking_pings(booking_id, recorded_at DESC);

-- ---------------------------------------------------------------------
-- Ratings & disputes
-- ---------------------------------------------------------------------
CREATE TABLE ratings (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  UUID NOT NULL REFERENCES bookings(id),
  rated_by    UUID NOT NULL REFERENCES users(id),
  rated_user  UUID NOT NULL REFERENCES users(id),
  score       INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
  comment     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (booking_id, rated_by)
);

CREATE TABLE disputes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id       UUID NOT NULL REFERENCES bookings(id),
  raised_by        UUID NOT NULL REFERENCES users(id),
  reason           TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'rejected')),
  resolution_note  TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at      TIMESTAMPTZ
);

CREATE INDEX idx_disputes_booking ON disputes(booking_id);

-- ---------------------------------------------------------------------
-- updated_at triggers (keeps this housekeeping out of application code)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_mover_profiles_updated_at BEFORE UPDATE ON mover_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_bookings_updated_at BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
