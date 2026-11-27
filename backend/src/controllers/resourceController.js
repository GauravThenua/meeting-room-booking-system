const pool = require('../config/db');
const { AppError } = require('../middleware/errorHandler');
const { parsePagination, parsePositiveInt } = require('../utils/validators');

// Cleans up facility tags: trims spaces and removes empty or duplicate entries using a Set.
function sanitizeFacilities(facilities) {
  if (!Array.isArray(facilities)) return [];
  const unique = new Set();
  for (const item of facilities) {
    if (typeof item === 'string' && item.trim()) {
      unique.add(item.trim());
    }
  }
  return Array.from(unique);
}

// Lists rooms/resources with optional search (name/location), minCapacity, facilities, availability, and pagination.
async function listResources(req, res, next) {
  try {
    const { search, minCapacity, facilities, isAvailable } = req.query;
    const { page, limit, offset } = parsePagination(req.query);

    // Build WHERE conditions dynamically using parameterized placeholders ($1, $2, ...) to prevent SQL injection.
    const conditions = [];
    const params = [];

    if (search && typeof search === 'string' && search.trim()) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(name ILIKE $${params.length} OR location ILIKE $${params.length})`);
    }

    if (minCapacity !== undefined && minCapacity !== '') {
      const parsedCapacity = parsePositiveInt(minCapacity);
      if (!parsedCapacity) {
        return next(new AppError('minCapacity must be a positive integer.', 400));
      }
      params.push(parsedCapacity);
      conditions.push(`capacity >= $${params.length}`);
    }

    if (facilities && typeof facilities === 'string' && facilities.trim()) {
      const facilityList = facilities
        .split(',')
        .map((f) => f.trim())
        .filter(Boolean);
      if (facilityList.length > 0) {
        params.push(facilityList);
        // PostgreSQL @> ("contains") checks that the room's facilities array includes EVERY selected facility.
        conditions.push(`facilities @> $${params.length}::text[]`);
      }
    }

    if (isAvailable === 'true' || isAvailable === 'false') {
      params.push(isAvailable === 'true');
      conditions.push(`is_available = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countQuery = `SELECT COUNT(*)::int AS total FROM resources ${whereClause}`;
    const countResult = await pool.query(countQuery, params);
    const total = countResult.rows[0].total;

    const dataParams = [...params, limit, offset];
    const dataQuery = `
      SELECT id, name, description, location, capacity, facilities, is_available, created_at, updated_at
      FROM resources
      ${whereClause}
      ORDER BY is_available DESC, name ASC
      LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}
    `;

    const { rows } = await pool.query(dataQuery, dataParams);

    // Fetch distinct facilities across all resources for filter UI
    const facilitiesRes = await pool.query(
      'SELECT DISTINCT UNNEST(facilities) AS facility FROM resources ORDER BY facility ASC'
    );

    return res.status(200).json({
      resources: rows,
      availableFacilities: facilitiesRes.rows.map((r) => r.facility),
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

// Fetches a single resource by its numeric ID (returns 404 if missing).
async function getResourceById(req, res, next) {
  try {
    const resourceId = parsePositiveInt(req.params.id);
    if (!resourceId) {
      return next(new AppError('Invalid resource ID.', 400));
    }

    const { rows } = await pool.query(
      'SELECT id, name, description, location, capacity, facilities, is_available, created_at, updated_at FROM resources WHERE id = $1',
      [resourceId]
    );

    if (rows.length === 0) {
      return next(new AppError('Resource not found.', 404));
    }

    return res.status(200).json({ resource: rows[0] });
  } catch (err) {
    return next(err);
  }
}

// Admin only: creates a new meeting room/resource after validating name, location, capacity, and facilities.
async function createResource(req, res, next) {
  try {
    const { name, description = '', location, capacity, facilities = [], is_available = true } = req.body || {};
    const errors = [];

    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 120) {
      errors.push('Resource name must be between 2 and 120 characters.');
    }
    if (!location || typeof location !== 'string' || location.trim().length < 2 || location.trim().length > 150) {
      errors.push('Location/building must be between 2 and 150 characters.');
    }
    const parsedCapacity = parsePositiveInt(capacity);
    if (!parsedCapacity) {
      errors.push('Capacity must be a positive integer.');
    }
    if (!Array.isArray(facilities)) {
      errors.push('Facilities must be an array of strings.');
    }

    if (errors.length > 0) {
      return next(new AppError(errors[0], 400, errors));
    }

    const cleanedFacilities = sanitizeFacilities(facilities);

    const { rows } = await pool.query(
      `INSERT INTO resources (name, description, location, capacity, facilities, is_available)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, description, location, capacity, facilities, is_available, created_at, updated_at`,
      [
        name.trim(),
        typeof description === 'string' ? description.trim() : '',
        location.trim(),
        parsedCapacity,
        cleanedFacilities,
        Boolean(is_available),
      ]
    );

    return res.status(201).json({
      message: 'Resource created successfully.',
      resource: rows[0],
    });
  } catch (err) {
    return next(err);
  }
}

// Admin only: updates an existing resource's details, capacity, facilities, or availability.
async function updateResource(req, res, next) {
  try {
    const resourceId = parsePositiveInt(req.params.id);
    if (!resourceId) {
      return next(new AppError('Invalid resource ID.', 400));
    }

    const { name, description = '', location, capacity, facilities = [], is_available } = req.body || {};
    const errors = [];

    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 120) {
      errors.push('Resource name must be between 2 and 120 characters.');
    }
    if (!location || typeof location !== 'string' || location.trim().length < 2 || location.trim().length > 150) {
      errors.push('Location/building must be between 2 and 150 characters.');
    }
    const parsedCapacity = parsePositiveInt(capacity);
    if (!parsedCapacity) {
      errors.push('Capacity must be a positive integer.');
    }
    if (!Array.isArray(facilities)) {
      errors.push('Facilities must be an array of strings.');
    }

    if (errors.length > 0) {
      return next(new AppError(errors[0], 400, errors));
    }

    const cleanedFacilities = sanitizeFacilities(facilities);

    const { rows } = await pool.query(
      `UPDATE resources
       SET name = $1,
           description = $2,
           location = $3,
           capacity = $4,
           facilities = $5,
           is_available = COALESCE($6, is_available),
           updated_at = NOW()
       WHERE id = $7
       RETURNING id, name, description, location, capacity, facilities, is_available, created_at, updated_at`,
      [
        name.trim(),
        typeof description === 'string' ? description.trim() : '',
        location.trim(),
        parsedCapacity,
        cleanedFacilities,
        typeof is_available === 'boolean' ? is_available : null,
        resourceId,
      ]
    );

    if (rows.length === 0) {
      return next(new AppError('Resource not found.', 404));
    }

    return res.status(200).json({
      message: 'Resource updated successfully.',
      resource: rows[0],
    });
  } catch (err) {
    return next(err);
  }
}

// Admin only: quickly enables or disables a resource without re-sending all room fields.
async function toggleResourceStatus(req, res, next) {
  try {
    const resourceId = parsePositiveInt(req.params.id);
    if (!resourceId) {
      return next(new AppError('Invalid resource ID.', 400));
    }

    const { is_available } = req.body || {};
    if (typeof is_available !== 'boolean') {
      return next(new AppError('is_available must be a boolean.', 400));
    }

    const { rows } = await pool.query(
      `UPDATE resources
       SET is_available = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id, name, description, location, capacity, facilities, is_available, created_at, updated_at`,
      [is_available, resourceId]
    );

    if (rows.length === 0) {
      return next(new AppError('Resource not found.', 404));
    }

    return res.status(200).json({
      message: `Resource ${is_available ? 'enabled' : 'disabled'} successfully.`,
      resource: rows[0],
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listResources,
  getResourceById,
  createResource,
  updateResource,
  toggleResourceStatus,
};
