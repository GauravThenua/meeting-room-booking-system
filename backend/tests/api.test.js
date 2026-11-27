const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test_secret_key';

const {
  isValidEmail,
  isValidDateString,
  validateBookingSchedule,
  parsePagination,
} = require('../src/utils/validators');
const { authenticate, authorizeRoles } = require('../src/middleware/authMiddleware');

test('isValidEmail validates emails properly', () => {
  assert.equal(isValidEmail('alice@company.com'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(isValidEmail(''), false);
});

test('isValidDateString rejects impossible dates', () => {
  assert.equal(isValidDateString('2026-12-01'), true);
  assert.equal(isValidDateString('2026-02-30'), false);
  assert.equal(isValidDateString('2026/12/01'), false);
});

test('validateBookingSchedule enforces future date/time and start < end', () => {
  const fixedNow = new Date(2026, 10, 26, 10, 30, 0); // 2026-11-26 10:30

  const pastDate = validateBookingSchedule('2026-11-25', '11:00', '12:00', fixedNow);
  assert.equal(pastDate.valid, false);
  assert.match(pastDate.error, /past dates/i);

  const pastTimeToday = validateBookingSchedule('2026-11-26', '09:00', '10:00', fixedNow);
  assert.equal(pastTimeToday.valid, false);
  assert.match(pastTimeToday.error, /future/i);

  const invalidOrder = validateBookingSchedule('2026-11-27', '14:00', '13:00', fixedNow);
  assert.equal(invalidOrder.valid, false);
  assert.match(invalidOrder.error, /after start time/i);

  const validSlot = validateBookingSchedule('2026-11-26', '11:00', '12:30', fixedNow);
  assert.equal(validSlot.valid, true);
  assert.equal(validSlot.normalizedStart, '11:00');
  assert.equal(validSlot.normalizedEnd, '12:30');
});

test('parsePagination bounds page and limit safely', () => {
  assert.deepEqual(parsePagination({ page: '2', limit: '15' }), { page: 2, limit: 15, offset: 15 });
  assert.deepEqual(parsePagination({ page: '-5', limit: '500' }), { page: 1, limit: 50, offset: 0 });
});

test('authenticate & authorizeRoles enforce JWT and RBAC', () => {
  const token = jwt.sign({ id: 1, email: 'emp@co.com', name: 'Emp', role: 'employee' }, process.env.JWT_SECRET);
  const req = { headers: { authorization: `Bearer ${token}` } };
  let capturedErr = null;
  authenticate(req, {}, (err) => {
    capturedErr = err || null;
  });

  assert.equal(capturedErr, null);
  assert.equal(req.user.role, 'employee');

  let rbacErr = null;
  authorizeRoles('admin')(req, {}, (err) => {
    rbacErr = err || null;
  });
  assert.ok(rbacErr);
  assert.equal(rbacErr.statusCode, 403);
});
