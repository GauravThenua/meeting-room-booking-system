require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');

async function initDb() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(schemaSql);

    // Seed default Admin and Employee accounts if not present
    const adminHash = await bcrypt.hash('Admin@123', 10);
    const employeeHash = await bcrypt.hash('Employee@123', 10);

    await client.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (email) DO NOTHING`,
      ['System Admin', 'admin@company.com', adminHash]
    );

    await client.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'employee')
       ON CONFLICT (email) DO NOTHING`,
      ['Gaurav Thenua', 'employee@company.com', employeeHash]
    );

    // Seed sample resources only if resources table is empty
    const { rows: existingResources } = await client.query('SELECT COUNT(*)::int AS count FROM resources');
    if (existingResources[0].count === 0) {
      const sampleResources = [
        [
          'Boardroom Alpha',
          'Executive glass-walled boardroom suited for client presentations and quarterly reviews.',
          'Building A - Floor 4',
          16,
          ['Projector', 'Video Conferencing', 'Whiteboard', 'Audio System'],
          true,
        ],
        [
          'Summit Hall',
          'Large town-hall style room with dual displays and tiered seating.',
          'Building A - Floor 1',
          40,
          ['Projector', 'Video Conferencing', 'Microphone', 'Audio System'],
          true,
        ],
        [
          'Huddle Pod 2B',
          'Quiet collaborative space ideal for sprint stand-ups and pair programming.',
          'Building B - Floor 2',
          6,
          ['Whiteboard', 'TV Display'],
          true,
        ],
        [
          'Innovation Lab',
          'Flexible workshop room with writable walls and modular seating.',
          'Building B - Floor 3',
          12,
          ['Whiteboard', 'Projector', 'Video Conferencing'],
          true,
        ],
        [
          'Focus Room 101',
          'Small private room for 1-on-1 interviews and confidential calls.',
          'Building A - Floor 2',
          4,
          ['Video Conferencing', 'TV Display'],
          true,
        ],
        [
          'Training Studio C',
          'Dedicated technical training room currently undergoing AV upgrade.',
          'Building C - Floor 1',
          24,
          ['Projector', 'Whiteboard', 'Microphone'],
          false,
        ],
      ];

      for (const r of sampleResources) {
        await client.query(
          `INSERT INTO resources (name, description, location, capacity, facilities, is_available)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          r
        );
      }
    }

    await client.query('COMMIT');
    console.log('Database schema initialized and seed data verified.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Database initialization failed:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

initDb();
