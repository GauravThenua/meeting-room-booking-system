const { Pool, types } = require('pg');

// By default, PostgreSQL converts DATE columns into JavaScript Date objects,
// which can shift the date by 1 day because of UTC timezone conversion.
// Setting parser for OID 1082 keeps DATE values as plain "YYYY-MM-DD" strings.
types.setTypeParser(1082, (val) => val);

// Create a reusable pool of PostgreSQL connections instead of opening a new connection per request.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// Catch unexpected idle client errors so the Node process logs them cleanly instead of crashing.
pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err);
});

module.exports = pool;
