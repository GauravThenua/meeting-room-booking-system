class AppError extends Error {
  constructor(message, statusCode = 500, errors = null) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

function notFoundHandler(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal server error';

  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Invalid JSON request body.';
  } else if (err.code === '22P02' || err.code === '22001') {
    statusCode = 400;
    message = 'Invalid input format or value length exceeded.';
  } else if (err.code === '23505') {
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
