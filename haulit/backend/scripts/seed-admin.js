// One-off helper: ensures the demo admin user exists in the current DB.
// Idempotent — safe to run repeatedly. Password: Password123!
const { query } = require('../src/config/db');

const ADMIN_ID = '33333333-3333-3333-3333-333333333333';
const HASH = '$2b$10$ZUWnlnoRtpp2NPpFo8ElBubpiTQjoE9RpylH8RfgEz0lW06n2zffS';

async function main() {
  await query(
    `INSERT INTO users (id, role, full_name, email, phone, password_hash)
     VALUES ($1, 'admin', 'Admin User', 'admin@example.com', '254712000003', $2)
     ON CONFLICT (id) DO NOTHING`,
    [ADMIN_ID, HASH]
  );
  const { rows } = await query(`SELECT id, role, full_name, email, phone FROM users WHERE role = 'admin'`);
  // eslint-disable-next-line no-console
  console.log('Admin users:', JSON.stringify(rows));
  process.exit(0);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Failed to seed admin:', err.message);
  process.exit(1);
});
