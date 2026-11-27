const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/;

// Checks basic email format like name@domain.com
function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_REGEX.test(email.trim());
}

// Checks both YYYY-MM-DD format AND that the calendar date actually exists
// (so impossible dates like 2026-02-30 are rejected because JS Date rolls them over to March).
function isValidDateString(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_REGEX.test(dateStr)) {
    return false;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

// Strips optional seconds (e.g. "10:30:00" -> "10:30") so all time comparisons stay uniform.
function normalizeTime(timeStr) {
  if (typeof timeStr !== 'string' || !TIME_REGEX.test(timeStr.trim())) {
    return null;
  }
  const parts = timeStr.trim().split(':');
  return `${parts[0]}:${parts[1]}`;
}

// Converts "HH:MM" into total minutes from midnight (e.g. "10:30" -> 630) for easy math comparison.
function toMinutes(timeStr) {
  const normalized = normalizeTime(timeStr);
  if (!normalized) return null;
  const [hours, minutes] = normalized.split(':').map(Number);
  return hours * 60 + minutes;
}

/**
 * Validates all date/time business rules for a new booking:
 * 1) Date & time formats must be valid
 * 2) End time must be strictly after start time
 * 3) Booking date cannot be in the past
 * 4) If booking is for today, start time must still be in the future
 * (`now` parameter allows unit tests to pass a fixed clock.)
 */
function validateBookingSchedule(bookingDate, startTime, endTime, now = new Date()) {
  if (!isValidDateString(bookingDate)) {
    return { valid: false, error: 'Booking date must be a valid YYYY-MM-DD date.' };
  }

  const normalizedStart = normalizeTime(startTime);
  const normalizedEnd = normalizeTime(endTime);
  if (!normalizedStart || !normalizedEnd) {
    return { valid: false, error: 'Start time and end time must be valid HH:MM times.' };
  }

  const startMins = toMinutes(normalizedStart);
  const endMins = toMinutes(normalizedEnd);
  if (startMins >= endMins) {
    return { valid: false, error: 'End time must be after start time.' };
  }

  // Format current local date as YYYY-MM-DD to compare cleanly with bookingDate string
  const todayStr = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');

  if (bookingDate < todayStr) {
    return { valid: false, error: 'Bookings cannot be made for past dates.' };
  }

  if (bookingDate === todayStr) {
    const currentMins = now.getHours() * 60 + now.getMinutes();
    if (startMins <= currentMins) {
      return { valid: false, error: 'Start time must be in the future for today.' };
    }
  }

  return { valid: true, normalizedStart, normalizedEnd };
}

// Safely parses page & limit query params, clamping page >= 1 and limit between 1 and 50
// so a client cannot request 100,000 rows at once and overload the database.
function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 10));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

// Ensures IDs and counts (like capacity or attendees) are whole numbers > 0.
function parsePositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

module.exports = {
  isValidEmail,
  isValidDateString,
  normalizeTime,
  toMinutes,
  validateBookingSchedule,
  parsePagination,
  parsePositiveInt,
};
