const API_BASE = '/api';

// Central fetch helper used by every page so we don't repeat headers, token logic, or error handling.
// Automatically attaches the JWT Bearer token from localStorage and throws readable backend errors.
export async function apiRequest(path, options = {}) {
  const token = localStorage.getItem('token');
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    // If an existing session token expired or became invalid, clear it from localStorage.
    if (response.status === 401 && path !== '/auth/login' && path !== '/auth/register') {
      localStorage.removeItem('token');
    }
    const err = new Error(data.message || 'Request failed');
    err.status = response.status;
    err.errors = data.errors;
    throw err;
  }

  return data;
}
