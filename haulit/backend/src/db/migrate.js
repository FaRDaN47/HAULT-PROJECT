// Minimal migration runner for the MVP stage: applies schema.sql in full.
// Fine while there's one schema file and one environment per developer;
// swap for a real migration tool (node-pg-migrate, Prisma Migrate, etc.)
// once multiple people are shipping schema changes against a shared DB.
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');

async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  // eslint-disable-next-line no-console
  console.log('Applying schema.sql...');
  await pool.query(sql);
  console.log('Schema applied successfully.');
  await pool.end();
}

migrate().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Migration failed:', err.message);
  process.exit(1);
});
