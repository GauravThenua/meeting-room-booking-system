require('dotenv').config();
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const pool = require('../src/config/db');

let server;
let baseUrl;
const createdUserIds = [];
const createdResourceIds = [];

async function api(path, { method = 'GET', token, body, rawBody } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined || rawBody !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function futureDate(daysAhead = 5) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://localhost:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  try {
    if (createdResourceIds.length > 0) {
      await pool.query('DELETE FROM resources WHERE id = ANY($1::int[])', [createdResourceIds]);
    }
    if (createdUserIds.length > 0) {
      await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [createdUserIds]);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});

test('End-to-end API, security, RBAC, booking workflow, and race condition suite', async () => {
  // 1. Unauthenticated & invalid token & malformed JSON checks
  const unauth = await api('/api/resources');
  assert.equal(unauth.status, 401);

  const badToken = await api('/api/resources', { token: 'invalid.jwt.token' });
  assert.equal(badToken.status, 401);

  const badJson = await api('/api/auth/login', { method: 'POST', rawBody: '{"bad":' });
  assert.equal(badJson.status, 400);

  // 2. Registration ignores client-supplied role (prevents privilege escalation)
  const uniqueSuffix = Date.now();
  const emp1Email = `test_emp1_${uniqueSuffix}@company.com`;
  const emp2Email = `test_emp2_${uniqueSuffix}@company.com`;

  const reg1 = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Test Employee 1', email: emp1Email, password: 'Password@123', role: 'admin' },
  });
  assert.equal(reg1.status, 201);
  assert.equal(reg1.data.user.role, 'employee');
  createdUserIds.push(reg1.data.user.id);
  const emp1Token = reg1.data.token;

  const reg2 = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Test Employee 2', email: emp2Email, password: 'Password@123' },
  });
  assert.equal(reg2.status, 201);
  createdUserIds.push(reg2.data.user.id);
  const emp2Token = reg2.data.token;

  // Duplicate email -> 409
  const dupReg = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Dup User', email: emp1Email, password: 'Password@123' },
  });
  assert.equal(dupReg.status, 409);

  // Wrong password -> 401
  const badLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: emp1Email, password: 'WrongPassword' },
  });
  assert.equal(badLogin.status, 401);

  // Seeded Admin login
  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@company.com', password: 'Admin@123' },
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, 'admin');
  const adminToken = adminLogin.data.token;

  // 3. Resource RBAC & CRUD & Search/Filters/Pagination
  const empCreateRes = await api('/api/resources', {
    method: 'POST',
    token: emp1Token,
    body: { name: 'Unauthorized Room', location: 'Floor 1', capacity: 5 },
  });
  assert.equal(empCreateRes.status, 403);

  const adminCreateRes = await api('/api/resources', {
    method: 'POST',
    token: adminToken,
    body: {
      name: `QA Room ${uniqueSuffix}`,
      description: 'Integration test room',
      location: 'Building Z - Floor 9',
      capacity: 8,
      facilities: ['Projector', 'Whiteboard'],
      is_available: true,
    },
  });
  assert.equal(adminCreateRes.status, 201);
  const roomId = adminCreateRes.data.resource.id;
  createdResourceIds.push(roomId);

  const searchRes = await api(
    `/api/resources?search=${encodeURIComponent(`QA Room ${uniqueSuffix}`)}&minCapacity=5&facilities=Projector,Whiteboard&page=1&limit=5`,
    { token: emp1Token }
  );
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.data.resources.length, 1);
  assert.equal(searchRes.data.pagination.total, 1);

  // Disable room -> booking must fail
  const disableRes = await api(`/api/resources/${roomId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { is_available: false },
  });
  assert.equal(disableRes.status, 200);
  assert.equal(disableRes.data.resource.is_available, false);

  const testDate = futureDate(7);
  const disabledBooking = await api('/api/bookings', {
    method: 'POST',
    token: emp1Token,
    body: {
      resource_id: roomId,
      booking_date: testDate,
      start_time: '10:00',
      end_time: '11:00',
      title: 'Blocked Disabled Test',
      purpose: 'Should fail on disabled room',
      attendees_count: 4,
    },
  });
  assert.equal(disabledBooking.status, 400);

  // Re-enable room
  const enableRes = await api(`/api/resources/${roomId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { is_available: true },
  });
  assert.equal(enableRes.status, 200);

  // 4. Booking validation checks
  const pastBooking = await api('/api/bookings', {
    method: 'POST',
    token: emp1Token,
    body: {
      resource_id: roomId,
      booking_date: '2020-01-01',
      start_time: '10:00',
      end_time: '11:00',
      title: 'Past Date',
      purpose: 'Should fail',
      attendees_count: 4,
    },
  });
  assert.equal(pastBooking.status, 400);

  const overCapacity = await api('/api/bookings', {
    method: 'POST',
    token: emp1Token,
    body: {
      resource_id: roomId,
      booking_date: testDate,
      start_time: '10:00',
      end_time: '11:00',
      title: 'Too Many People',
      purpose: 'Should fail capacity',
      attendees_count: 15,
    },
  });
  assert.equal(overCapacity.status, 400);

  // 5. Concurrent double-booking race condition test
  const [raceA, raceB] = await Promise.all([
    api('/api/bookings', {
      method: 'POST',
      token: emp1Token,
      body: {
        resource_id: roomId,
        booking_date: testDate,
        start_time: '10:00',
        end_time: '11:30',
        title: 'Race A',
        purpose: 'Concurrent test A',
        attendees_count: 4,
      },
    }),
    api('/api/bookings', {
      method: 'POST',
      token: emp2Token,
      body: {
        resource_id: roomId,
        booking_date: testDate,
        start_time: '10:30',
        end_time: '12:00',
        title: 'Race B',
        purpose: 'Concurrent test B',
        attendees_count: 4,
      },
    }),
  ]);
  const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409]);

  const winnerBookingId = raceA.status === 201 ? raceA.data.booking.id : raceB.data.booking.id;
  const winnerToken = raceA.status === 201 ? emp1Token : emp2Token;
  const otherToken = raceA.status === 201 ? emp2Token : emp1Token;

  // Non-overlapping booking for rejection test
  const secondBooking = await api('/api/bookings', {
    method: 'POST',
    token: emp2Token,
    body: {
      resource_id: roomId,
      booking_date: testDate,
      start_time: '14:00',
      end_time: '15:00',
      title: 'Afternoon Sync',
      purpose: 'Testing admin rejection',
      attendees_count: 3,
    },
  });
  assert.equal(secondBooking.status, 201);
  const secondBookingId = secondBooking.data.booking.id;

  // 6. Admin workflow & RBAC
  const empApproveAttempt = await api(`/api/bookings/${winnerBookingId}/approve`, {
    method: 'PATCH',
    token: emp1Token,
  });
  assert.equal(empApproveAttempt.status, 403);

  const approveRes = await api(`/api/bookings/${winnerBookingId}/approve`, {
    method: 'PATCH',
    token: adminToken,
  });
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.data.booking.status, 'approved');

  // Re-approving non-pending booking -> 400
  const reApprove = await api(`/api/bookings/${winnerBookingId}/approve`, {
    method: 'PATCH',
    token: adminToken,
  });
  assert.equal(reApprove.status, 400);

  // Reject without reason -> 400
  const rejectNoReason = await api(`/api/bookings/${secondBookingId}/reject`, {
    method: 'PATCH',
    token: adminToken,
    body: { rejection_reason: '' },
  });
  assert.equal(rejectNoReason.status, 400);

  // Reject with reason -> 200
  const rejectValid = await api(`/api/bookings/${secondBookingId}/reject`, {
    method: 'PATCH',
    token: adminToken,
    body: { rejection_reason: 'Room reserved for maintenance' },
  });
  assert.equal(rejectValid.status, 200);
  assert.equal(rejectValid.data.booking.status, 'rejected');

  // 7. Cancel ownership & workflow
  const unauthorizedCancel = await api(`/api/bookings/${winnerBookingId}/cancel`, {
    method: 'PATCH',
    token: otherToken,
    body: { cancellation_reason: 'Hijack attempt' },
  });
  assert.equal(unauthorizedCancel.status, 403);

  const ownerCancel = await api(`/api/bookings/${winnerBookingId}/cancel`, {
    method: 'PATCH',
    token: winnerToken,
    body: { cancellation_reason: 'Rescheduled to next week' },
  });
  assert.equal(ownerCancel.status, 200);
  assert.equal(ownerCancel.data.booking.status, 'cancelled');

  // Cancelled slot can now be booked again
  const rebook = await api('/api/bookings', {
    method: 'POST',
    token: emp1Token,
    body: {
      resource_id: roomId,
      booking_date: testDate,
      start_time: '10:00',
      end_time: '11:00',
      title: 'Rebooked Slot',
      purpose: 'Slot freed after cancel',
      attendees_count: 5,
    },
  });
  assert.equal(rebook.status, 201);

  // 8. History & Dashboard endpoints
  const historyRes = await api('/api/bookings/my?page=1&limit=10', { token: emp2Token });
  assert.equal(historyRes.status, 200);
  assert.ok(historyRes.data.bookings.some((b) => b.rejection_reason === 'Room reserved for maintenance'));

  const adminFilterRes = await api(`/api/bookings?resourceId=${roomId}&status=pending`, { token: adminToken });
  assert.equal(adminFilterRes.status, 200);
  assert.equal(adminFilterRes.data.bookings.length, 1);

  const empDash = await api('/api/dashboard', { token: emp1Token });
  assert.equal(empDash.status, 200);
  assert.ok('total_bookings' in empDash.data.userSummary);

  const adminDash = await api('/api/dashboard', { token: adminToken });
  assert.equal(adminDash.status, 200);
  assert.ok('total_resources' in adminDash.data.adminSummary);
  assert.ok(Array.isArray(adminDash.data.resourceUtilization));
});
