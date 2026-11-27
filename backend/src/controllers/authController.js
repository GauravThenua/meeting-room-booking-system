const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { AppError } = require('../middleware/errorHandler');
const { isValidEmail } = require('../utils/validators');

// Creates a signed JWT containing basic user identity and role.
// The frontend sends this token on every protected API call.
function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
  );
}

// Registers a new employee account: validates fields, checks duplicate email,
// hashes the password with bcrypt, and forces role = 'employee' for security.
async function register(req, res, next) {
  try {
    const { name, email, password } = req.body || {};
    const errors = [];

    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      errors.push('Name must be between 2 and 100 characters.');
    }
    if (!isValidEmail(email) || email.trim().length > 150) {
      errors.push('A valid email address (max 150 characters) is required.');
    }
    if (!password || typeof password !== 'string' || password.length < 6 || password.length > 128) {
      errors.push('Password must be between 6 and 128 characters.');
    }

    if (errors.length > 0) {
      return next(new AppError(errors[0], 400, errors));
    }

    const normalizedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      return next(new AppError('An account with this email already exists.', 409));
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Self-registration always assigns the standard 'employee' role
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'employee')
       RETURNING id, name, email, role, created_at`,
      [trimmedName, normalizedEmail, passwordHash]
    );

    const user = rows[0];
    const token = signToken(user);

    return res.status(201).json({
      message: 'Registration successful.',
      token,
      user,
    });
  } catch (err) {
    return next(err);
  }
}

// Logs a user in by finding the email and comparing the plain password with the stored bcrypt hash.
// Returns the same generic 401 message whether email or password is wrong to avoid leaking valid emails.
async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};

    if (!isValidEmail(email) || !password || typeof password !== 'string') {
      return next(new AppError('Email and password are required.', 400));
    }

    const normalizedEmail = email.trim().toLowerCase();
    const { rows } = await pool.query(
      'SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = $1',
      [normalizedEmail]
    );

    if (rows.length === 0) {
      return next(new AppError('Invalid email or password.', 401));
    }

    const userRecord = rows[0];
    const isMatch = await bcrypt.compare(password, userRecord.password_hash);
    if (!isMatch) {
      return next(new AppError('Invalid email or password.', 401));
    }

    const user = {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      role: userRecord.role,
      created_at: userRecord.created_at,
    };

    const token = signToken(user);

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user,
    });
  } catch (err) {
    return next(err);
  }
}

// Returns fresh profile details for the currently logged-in user (called when React app refreshes).
async function getMe(req, res, next) {
  try {
    const { rows } = await pool.query(
      'SELECT id, name, email, role, created_at FROM users WHERE id = $1',
      [req.user.id]
    );

    if (rows.length === 0) {
      return next(new AppError('User account not found.', 404));
    }

    return res.status(200).json({ user: rows[0] });
  } catch (err) {
    return next(err);
  }
}

module.exports = { register, login, getMe };
