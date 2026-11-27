const jwt = require('jsonwebtoken');
const { AppError } = require('../middleware/errorHandler');

/**
 * Step 1 of security (Authentication):
 * Checks if the request has a valid "Authorization: Bearer <token>" header.
 * If valid, decodes the user info from the JWT and saves it in req.user for later controllers.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authentication required. Please log in.', 401));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError('Authentication token is missing.', 401));
  }

  try {
    // Verify signature using our secret key; throws if token was tampered with or expired.
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role,
    };
    return next();
  } catch (err) {
    return next(new AppError('Invalid or expired authentication token.', 401));
  }
}

/**
 * Step 2 of security (Authorization / RBAC):
 * Runs after authenticate(). Checks whether the logged-in user's role is allowed
 * to access this route (for example, only 'admin' can add/edit rooms or approve bookings).
 */
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('Forbidden: insufficient permissions for this action.', 403));
    }
    return next();
  };
}

module.exports = { authenticate, authorizeRoles };
