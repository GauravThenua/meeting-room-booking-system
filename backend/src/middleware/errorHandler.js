// Custom error class so controllers can throw clean HTTP status codes (400, 401, 403, 404, 409)
// instead of writing res.status(...).json(...) everywhere.
class AppError extends Error {
  constructor(message, statusCode = 500, errors = null) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

// Catches any request URL that did not match our defined routes and sends a 404 error.
function notFoundHandler(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

// Central Express error middleware (4 arguments). Every next(err) ends up here
// so all API errors return a consistent JSON structure: { message, errors? }.
function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal server error';

  // Convert malformed JSON body or common PostgreSQL errors into clean 4xx client errors
  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Invalid JSON request body.';
  } else if (err.code === '22P02' || err.code === '22001') {
    // 22P02 = invalid input syntax (e.g. text in integer column), 22001 = string too long
    statusCode = 400;
    message = 'Invalid input format or value length exceeded.';
  } else if (err.code === '23505') {
    // 23505 = unique constraint violation (e.g. duplicate email)
    statusCode = 409;
    message = 'Resource already exists (duplicate value).';
  }

  const payload = { message };

  if (err.errors) {
    payload.errors = err.errors;
  }

  if (statusCode >= 500) {
    console.error('Server Error:', err);
  }

  res.status(statusCode).json(payload);
}

module.exports = { AppError, notFoundHandler, errorHandler };
