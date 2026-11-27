const pool = require('../config/db');

// Returns role-based dashboard numbers in a single API call:
// - Everyone gets their own personal booking counts + next 5 upcoming bookings.
// - Admins also get total resources, pending approval queue, and per-room utilization stats.
async function getDashboardStats(req, res, next) {
  try {
    const userId = req.user.id;
    const isAdmin = req.user.role === 'admin';

    // FILTER (WHERE ...) lets PostgreSQL calculate all status counts in one table scan.
    const userSummaryRes = await pool.query(
      `SELECT
         COUNT(*)::int AS total_bookings,
         COUNT(*) FILTER (WHERE status IN ('pending', 'approved') AND booking_date >= CURRENT_DATE)::int AS upcoming_bookings,
         COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_requests,
         COUNT(*) FILTER (WHERE status = 'approved')::int AS approved_bookings,
         COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected_bookings,
         COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_bookings
       FROM bookings
       WHERE user_id = $1`,
      [userId]
    );

    const upcomingListRes = await pool.query(
      `SELECT
         b.id,
         b.title,
         b.booking_date,
         TO_CHAR(b.start_time, 'HH24:MI') AS start_time,
         TO_CHAR(b.end_time, 'HH24:MI') AS end_time,
         b.status,
         r.name AS resource_name,
         r.location AS resource_location
       FROM bookings b
       JOIN resources r ON b.resource_id = r.id
       WHERE b.user_id = $1
         AND b.status IN ('pending', 'approved')
         AND b.booking_date >= CURRENT_DATE
       ORDER BY b.booking_date ASC, b.start_time ASC
       LIMIT 5`,
      [userId]
    );

    const payload = {
      role: req.user.role,
      userSummary: userSummaryRes.rows[0],
      upcomingList: upcomingListRes.rows,
    };

    if (isAdmin) {
      const [resourceCountsRes, bookingCountsRes, utilizationRes, pendingQueueRes] = await Promise.all([
        pool.query(`
          SELECT
            COUNT(*)::int AS total_resources,
            COUNT(*) FILTER (WHERE is_available = TRUE)::int AS available_resources,
            COUNT(*) FILTER (WHERE is_available = FALSE)::int AS disabled_resources
          FROM resources
        `),
        pool.query(`
          SELECT
            COUNT(*)::int AS total_bookings,
            COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_approval_requests,
            COUNT(*) FILTER (WHERE status = 'approved')::int AS approved_bookings,
            COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected_bookings,
            COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_bookings
          FROM bookings
        `),
        pool.query(`
          SELECT
            r.id,
            r.name,
            r.location,
            r.capacity,
            r.is_available,
            COUNT(b.id)::int AS total_bookings,
            COUNT(b.id) FILTER (WHERE b.status = 'approved')::int AS approved_bookings,
            COUNT(b.id) FILTER (WHERE b.status = 'pending')::int AS pending_bookings,
            COALESCE(
              ROUND(
                SUM(
                  CASE
                    WHEN b.status = 'approved'
                    THEN EXTRACT(EPOCH FROM (b.end_time - b.start_time)) / 3600.0
                    ELSE 0
                  END
                )::numeric,
                1
              ),
              0
            )::float AS approved_hours
          FROM resources r
          LEFT JOIN bookings b ON r.id = b.resource_id
          GROUP BY r.id
          ORDER BY approved_bookings DESC, total_bookings DESC, r.name ASC
        `),
        pool.query(`
          SELECT
            b.id,
            b.title,
            b.booking_date,
            TO_CHAR(b.start_time, 'HH24:MI') AS start_time,
            TO_CHAR(b.end_time, 'HH24:MI') AS end_time,
            b.attendees_count,
            u.name AS user_name,
            r.name AS resource_name
          FROM bookings b
          JOIN users u ON b.user_id = u.id
          JOIN resources r ON b.resource_id = r.id
          WHERE b.status = 'pending'
          ORDER BY b.booking_date ASC, b.start_time ASC
          LIMIT 5
        `),
      ]);

      payload.adminSummary = {
        ...resourceCountsRes.rows[0],
        ...bookingCountsRes.rows[0],
      };
      payload.resourceUtilization = utilizationRes.rows;
      payload.pendingQueue = pendingQueueRes.rows;
    }

    return res.status(200).json(payload);
  } catch (err) {
    return next(err);
  }
}

module.exports = { getDashboardStats };
