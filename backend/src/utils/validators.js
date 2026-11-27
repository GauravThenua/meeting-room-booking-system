const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/;

function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_REGEX.test(email.trim());
}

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

function normalizeTime(timeStr) {
  if (typeof timeStr !== 'string' || !TIME_REGEX.test(timeStr.trim())) {
    return null;
  }
  const parts = timeStr.trim().split(':');
  return `${parts[0]}:${parts[1]}`;
}

function toMinutes(timeStr) {
  const normalized = normalizeTime(timeStr);
  if (!normalized) return null;
  const [hours, minutes] = normalized.split(':').map(Number);
  return hours * 60 + minutes;
}

/**
 * Validates booking date & time against current local date/time.
 * Returns { valid: boolean, error?: string, normalizedStart?: string, normalizedEnd?: string }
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

function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 10));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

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
