const { Pool } = require('pg');
const env = require('./env');

const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 20, // connection pool cap — plenty for an MVP's request volume, cheap to raise later
  idleTimeoutMillis: 30000,
  ssl: env.nodeEnv === 'production' ? { rejectUnauthorized: false } : false,
});

pool.on('error', (err) => {
  // eslint-disable-next-line no-console
  console.error('Unexpected Postgres pool error', err);
});

/**
 * Run a single parameterized query. Always use $1, $2... placeholders —
 * never string-concatenate user input into SQL.
 */
async function query(text, params) {
  return pool.query(text, params);
}

/**
 * Run a callback inside a BEGIN/COMMIT transaction, rolling back on any
 * thrown error. Use this whenever a request needs more than one write to
 * stay consistent (e.g. booking status change + escrow ledger entry).
 */
async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withTransaction };
