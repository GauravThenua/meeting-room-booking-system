const pool = require('../config/db');
const { AppError } = require('../middleware/errorHandler');
const {
  validateBookingSchedule,
  parsePagination,
  parsePositiveInt,
  isValidDateString,
  toMinutes,
} = require('../utils/validators');

const VALID_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];

/**
 * Creates a new booking request (status starts as 'pending').
 * Logic & safety order:
 * 1) Validate inputs + check booking date/time is not in the past and start < end.
 * 2) Start a DB transaction and lock the room row (FOR UPDATE) so two concurrent users cannot double-book.
 * 3) Check the room exists, is enabled (is_available), and attendees_count fits capacity.
 * 4) Check for any overlapping 'pending' or 'approved' booking (S1 < E2 AND E1 > S2).
 * 5) Insert booking and COMMIT (or ROLLBACK on any failure).
 */
async function createBooking(req, res, next) {
  const client = await pool.connect();
  try {
    const {
      resource_id,
      booking_date,
      start_time,
      end_time,
      title,
      purpose,
      attendees_count,
    } = req.body || {};

    const resourceId = parsePositiveInt(resource_id);
    const attendees = parsePositiveInt(attendees_count);

    const errors = [];
    if (!resourceId) errors.push('Please select a valid resource.');
    if (!title || typeof title !== 'string' || title.trim().length < 2 || title.trim().length > 150) {
      errors.push('Meeting title must be between 2 and 150 characters.');
    }
    if (!purpose || typeof purpose !== 'string' || purpose.trim().length < 3) {
      errors.push('Meeting purpose must be at least 3 characters.');
    }
    if (!attendees) {
      errors.push('Number of attendees must be a positive integer.');
    }

    const scheduleCheck = validateBookingSchedule(booking_date, start_time, end_time);
    if (!scheduleCheck.valid) {
      errors.push(scheduleCheck.error);
    }

    if (errors.length > 0) {
      return next(new AppError(errors[0], 400, errors));
    }

    await client.query('BEGIN');

    // Lock the resource row to prevent race conditions on concurrent overlapping bookings
    const resourceRes = await client.query(
      'SELECT id, name, capacity, is_available FROM resources WHERE id = $1 FOR UPDATE',
      [resourceId]
    );

    if (resourceRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return next(new AppError('Selected resource does not exist.', 404));
    }

    const resource = resourceRes.rows[0];
    if (!resource.is_available) {
      await client.query('ROLLBACK');
      return next(new AppError('This resource is currently disabled and unavailable for booking.', 400));
    }

    if (attendees > resource.capacity) {
      await client.query('ROLLBACK');
      return next(
        new AppError(
          `Attendee count (${attendees}) exceeds ${resource.name}'s capacity of ${resource.capacity}.`,
          400
        )
      );
    }

    // Check for overlapping active (pending or approved) bookings
    const overlapRes = await client.query(
      `SELECT id, start_time, end_time, status
       FROM bookings
       WHERE resource_id = $1
         AND booking_date = $2
         AND status IN ('pending', 'approved')
         AND start_time < $4::time
         AND end_time > $3::time
       LIMIT 1`,
      [resourceId, booking_date, scheduleCheck.normalizedStart, scheduleCheck.normalizedEnd]
    );

    if (overlapRes.rows.length > 0) {
      const conflict = overlapRes.rows[0];
      await client.query('ROLLBACK');
      return next(
        new AppError(
          `Time slot conflicts with an existing ${conflict.status} booking (${conflict.start_time.slice(0, 5)} - ${conflict.end_time.slice(0, 5)}).`,
          409
        )
      );
    }

    const insertRes = await client.query(
      `INSERT INTO bookings (user_id, resource_id, booking_date, start_time, end_time, title, purpose, attendees_count, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
       RETURNING *`,
      [
        req.user.id,
        resourceId,
        booking_date,
        scheduleCheck.normalizedStart,
        scheduleCheck.normalizedEnd,
        title.trim(),
        purpose.trim(),
        attendees,
      ]
    );

    await client.query('COMMIT');

    return res.status(201).json({
      message: 'Booking request submitted successfully and is pending approval.',
      booking: insertRes.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
}

// Returns the logged-in user's booking history (with room info and admin review/rejection details).
// Supports filtering by status & date plus pagination.
async function getMyBookings(req, res, next) {
  try {
    const { status, date } = req.query;
    const { page, limit, offset } = parsePagination(req.query);

    const conditions = ['b.user_id = $1'];
    const params = [req.user.id];

    if (status && status !== 'all') {
      if (!VALID_STATUSES.includes(status)) {
        return next(new AppError('Invalid status filter.', 400));
      }
      params.push(status);
      conditions.push(`b.status = $${params.length}`);
    }

    if (date) {
      if (!isValidDateString(date)) {
        return next(new AppError('Invalid date filter. Use YYYY-MM-DD.', 400));
      }
      params.push(date);
      conditions.push(`b.booking_date = $${params.length}`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM bookings b ${whereClause}`,
      params
    );
    const total = countRes.rows[0].total;

    const dataParams = [...params, limit, offset];
    const { rows } = await pool.query(
      `SELECT
         b.id,
         b.user_id,
         b.resource_id,
         r.name AS resource_name,
         r.location AS resource_location,
         r.capacity AS resource_capacity,
         b.booking_date,
         TO_CHAR(b.start_time, 'HH24:MI') AS start_time,
         TO_CHAR(b.end_time, 'HH24:MI') AS end_time,
         b.title,
         b.purpose,
         b.attendees_count,
         b.status,
         b.rejection_reason,
         b.cancellation_reason,
         b.reviewed_by,
         rev.name AS reviewed_by_name,
         b.reviewed_at,
         b.created_at,
         b.updated_at
       FROM bookings b
       JOIN resources r ON b.resource_id = r.id
       LEFT JOIN users rev ON b.reviewed_by = rev.id
       ${whereClause}
       ORDER BY b.created_at DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams
    );

    return res.status(200).json({
      bookings: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    return next(err);
  }
}

// Admin only: lists all bookings across all users and rooms, sorted with 'pending' requests first.
// Supports filtering by status, date, resourceId, userId, or userSearch + pagination.
async function getAllBookings(req, res, next) {
  try {
    const { status, date, resourceId, userId, userSearch } = req.query;
    const { page, limit, offset } = parsePagination(req.query);

    const conditions = [];
    const params = [];

    if (status && status !== 'all') {
      if (!VALID_STATUSES.includes(status)) {
        return next(new AppError('Invalid status filter.', 400));
      }
      params.push(status);
      conditions.push(`b.status = $${params.length}`);
    }

    if (date) {
      if (!isValidDateString(date)) {
        return next(new AppError('Invalid date filter. Use YYYY-MM-DD.', 400));
      }
      params.push(date);
      conditions.push(`b.booking_date = $${params.length}`);
    }

    if (resourceId) {
      const parsedResourceId = parsePositiveInt(resourceId);
      if (!parsedResourceId) {
        return next(new AppError('Invalid resourceId filter.', 400));
      }
      params.push(parsedResourceId);
      conditions.push(`b.resource_id = $${params.length}`);
    }

    if (userId) {
      const parsedUserId = parsePositiveInt(userId);
      if (!parsedUserId) {
        return next(new AppError('Invalid userId filter.', 400));
      }
      params.push(parsedUserId);
      conditions.push(`b.user_id = $${params.length}`);
    }

    if (userSearch && typeof userSearch === 'string' && userSearch.trim()) {
      params.push(`%${userSearch.trim()}%`);
      conditions.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM bookings b
       JOIN users u ON b.user_id = u.id
       ${whereClause}`,
      params
    );
    const total = countRes.rows[0].total;

    const dataParams = [...params, limit, offset];
    const { rows } = await pool.query(
      `SELECT
         b.id,
         b.user_id,
         u.name AS user_name,
         u.email AS user_email,
         b.resource_id,
         r.name AS resource_name,
         r.location AS resource_location,
         r.capacity AS resource_capacity,
         b.booking_date,
         TO_CHAR(b.start_time, 'HH24:MI') AS start_time,
         TO_CHAR(b.end_time, 'HH24:MI') AS end_time,
         b.title,
         b.purpose,
         b.attendees_count,
         b.status,
         b.rejection_reason,
         b.cancellation_reason,
         b.reviewed_by,
         rev.name AS reviewed_by_name,
         b.reviewed_at,
         b.created_at,
         b.updated_at
       FROM bookings b
       JOIN users u ON b.user_id = u.id
       JOIN resources r ON b.resource_id = r.id
       LEFT JOIN users rev ON b.reviewed_by = rev.id
       ${whereClause}
       ORDER BY
         CASE WHEN b.status = 'pending' THEN 0 ELSE 1 END,
         b.booking_date ASC,
         b.start_time ASC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams
    );

    // Also return compact users & resources lists for admin filter dropdowns
    const [resourcesList, usersList] = await Promise.all([
      pool.query('SELECT id, name FROM resources ORDER BY name ASC'),
      pool.query('SELECT id, name, email FROM users ORDER BY name ASC'),
    ]);

    return res.status(200).json({
      bookings: rows,
      filterOptions: {
        resources: resourcesList.rows,
        users: usersList.rows,
      },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    return next(err);
  }
}

// Admin only: approves a 'pending' booking inside a transaction.
// Locks the booking row, verifies the room is still enabled, and re-checks for approved overlaps before saving.
async function approveBooking(req, res, next) {
  const client = await pool.connect();
  try {
    const bookingId = parsePositiveInt(req.params.id);
    if (!bookingId) {
      return next(new AppError('Invalid booking ID.', 400));
    }

    await client.query('BEGIN');

    const bookingRes = await client.query(
      `SELECT b.*, r.is_available
       FROM bookings b
       JOIN resources r ON b.resource_id = r.id
       WHERE b.id = $1
       FOR UPDATE OF b`,
      [bookingId]
    );

    if (bookingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return next(new AppError('Booking not found.', 404));
    }

    const booking = bookingRes.rows[0];
    if (booking.status !== 'pending') {
      await client.query('ROLLBACK');
      return next(new AppError(`Only pending bookings can be approved (current status: ${booking.status}).`, 400));
    }

    if (!booking.is_available) {
      await client.query('ROLLBACK');
      return next(new AppError('Cannot approve booking because the resource is currently disabled.', 400));
    }

    const overlapRes = await client.query(
      `SELECT id FROM bookings
       WHERE resource_id = $1
         AND booking_date = $2
         AND id <> $3
         AND status = 'approved'
         AND start_time < $5::time
         AND end_time > $4::time
       LIMIT 1`,
      [booking.resource_id, booking.booking_date, booking.id, booking.start_time, booking.end_time]
    );

    if (overlapRes.rows.length > 0) {
      await client.query('ROLLBACK');
      return next(new AppError('Cannot approve: another approved booking overlaps this slot.', 409));
    }

    const updated = await client.query(
      `UPDATE bookings
       SET status = 'approved',
           reviewed_by = $1,
           reviewed_at = NOW(),
           rejection_reason = NULL,
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [req.user.id, bookingId]
    );

    await client.query('COMMIT');
    return res.status(200).json({
      message: 'Booking approved successfully.',
      booking: updated.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
}

// Admin only: rejects a 'pending' booking. A rejection_reason is mandatory so the employee knows why.
async function rejectBooking(req, res, next) {
  try {
    const bookingId = parsePositiveInt(req.params.id);
    if (!bookingId) {
      return next(new AppError('Invalid booking ID.', 400));
    }

    const { rejection_reason } = req.body || {};
    if (!rejection_reason || typeof rejection_reason !== 'string' || rejection_reason.trim().length < 3) {
      return next(new AppError('A rejection reason (at least 3 characters) is required.', 400));
    }

    const existing = await pool.query('SELECT id, status FROM bookings WHERE id = $1', [bookingId]);
    if (existing.rows.length === 0) {
      return next(new AppError('Booking not found.', 404));
    }
    if (existing.rows[0].status !== 'pending') {
      return next(new AppError(`Only pending bookings can be rejected (current status: ${existing.rows[0].status}).`, 400));
    }

    const { rows } = await pool.query(
      `UPDATE bookings
       SET status = 'rejected',
           rejection_reason = $1,
           reviewed_by = $2,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [rejection_reason.trim(), req.user.id, bookingId]
    );

    return res.status(200).json({
      message: 'Booking rejected.',
      booking: rows[0],
    });
  } catch (err) {
    return next(err);
  }
}

// Cancels a 'pending' or 'approved' booking.
// Security & rules: only the booking owner (or an admin) can cancel, and past/ended bookings cannot be cancelled.
async function cancelBooking(req, res, next) {
  try {
    const bookingId = parsePositiveInt(req.params.id);
    if (!bookingId) {
      return next(new AppError('Invalid booking ID.', 400));
    }

    const { cancellation_reason = '' } = req.body || {};

    const existingRes = await pool.query(
      `SELECT id, user_id, booking_date, TO_CHAR(end_time, 'HH24:MI') AS end_time, status
       FROM bookings WHERE id = $1`,
      [bookingId]
    );

    if (existingRes.rows.length === 0) {
      return next(new AppError('Booking not found.', 404));
    }

    const booking = existingRes.rows[0];
    if (booking.user_id !== req.user.id && req.user.role !== 'admin') {
      return next(new AppError('You are not authorized to cancel this booking.', 403));
    }

    if (!['pending', 'approved'].includes(booking.status)) {
      return next(new AppError(`Booking cannot be cancelled because it is already ${booking.status}.`, 400));
    }

    const now = new Date();
    const todayStr = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');

    if (booking.booking_date < todayStr) {
      return next(new AppError('Past bookings cannot be cancelled.', 400));
    }

    if (booking.booking_date === todayStr) {
      const currentMins = now.getHours() * 60 + now.getMinutes();
      const endMins = toMinutes(booking.end_time);
      if (endMins !== null && endMins <= currentMins) {
        return next(new AppError('Bookings that have already ended cannot be cancelled.', 400));
      }
    }

    const reasonText =
      typeof cancellation_reason === 'string' && cancellation_reason.trim()
        ? cancellation_reason.trim()
        : 'Cancelled by user';

    const { rows } = await pool.query(
      `UPDATE bookings
       SET status = 'cancelled',
           cancellation_reason = $1,
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [reasonText, bookingId]
    );

    return res.status(200).json({
      message: 'Booking cancelled successfully.',
      booking: rows[0],
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createBooking,
  getMyBookings,
  getAllBookings,
  approveBooking,
  rejectBooking,
  cancelBooking,
};
