-- Minimal seed: one verified demo mover + one demo customer so the app has
-- something to look at immediately after a fresh migration.
-- Password for both is: Password123!  (bcrypt hash below)

INSERT INTO users (id, role, full_name, email, phone, password_hash)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'customer', 'Amina Otieno', 'amina@example.com', '254712000001', '$2b$10$ZUWnlnoRtpp2NPpFo8ElBubpiTQjoE9RpylH8RfgEz0lW06n2zffS'),
  ('22222222-2222-2222-2222-222222222222', 'mover', 'David Kariuki', 'david@example.com', '254712000002', '$2b$10$ZUWnlnoRtpp2NPpFo8ElBubpiTQjoE9RpylH8RfgEz0lW06n2zffS'),
  ('33333333-3333-3333-3333-333333333333', 'admin', 'Admin User', 'admin@example.com', '254712000003', '$2b$10$ZUWnlnoRtpp2NPpFo8ElBubpiTQjoE9RpylH8RfgEz0lW06n2zffS')
ON CONFLICT (id) DO NOTHING;

INSERT INTO mover_profiles (user_id, vehicle_type, vehicle_plate, national_id_number, verification_status, is_available)
VALUES
  ('22222222-2222-2222-2222-222222222222', 'box_truck', 'KDA 245B', '30112233', 'verified', true)
ON CONFLICT (user_id) DO NOTHING;
