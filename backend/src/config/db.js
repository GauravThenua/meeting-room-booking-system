const { Pool, types } = require('pg');

// Return PostgreSQL DATE (OID 1082) as plain YYYY-MM-DD string to prevent timezone shifts
types.setTypeParser(1082, (val) => val);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err);
});

module.exports = pool;
