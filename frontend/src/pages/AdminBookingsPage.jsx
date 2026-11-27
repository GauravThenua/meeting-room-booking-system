import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import Pagination from '../components/Pagination';

export default function AdminBookingsPage() {
  const [searchParams] = useSearchParams();
  const [bookings, setBookings] = useState([]);
  const [filterOptions, setFilterOptions] = useState({ resources: [], users: [] });
  const [pagination, setPagination] = useState(null);

  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || 'all');
  const [dateFilter, setDateFilter] = useState('');
  const [resourceFilter, setResourceFilter] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [rejectingBooking, setRejectingBooking] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const fetchAllBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '10');
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (dateFilter) params.set('date', dateFilter);
      if (resourceFilter) params.set('resourceId', resourceFilter);
      if (userFilter) params.set('userId', userFilter);

      const data = await apiRequest(`/bookings?${params.toString()}`);
      setBookings(data.bookings);
      if (data.filterOptions) setFilterOptions(data.filterOptions);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, dateFilter, resourceFilter, userFilter]);

  useEffect(() => {
    fetchAllBookings();
  }, [fetchAllBookings]);

  // Admin approves a pending booking (server re-checks overlaps & availability).
  async function handleApprove(bookingId) {
    setError('');
    setToast('');
    setActionBusy(true);
    try {
      await apiRequest(`/bookings/${bookingId}/approve`, { method: 'PATCH' });
      setToast('Booking approved successfully.');
      fetchAllBookings();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  // Admin rejects a pending booking with a mandatory rejection_reason.
  async function handleRejectSubmit(e) {
    e.preventDefault();
    if (!rejectingBooking) return;

    setRejectError('');
    setToast('');
    setActionBusy(true);
    try {
      await apiRequest(`/bookings/${rejectingBooking.id}/reject`, {
        method: 'PATCH',
        body: JSON.stringify({ rejection_reason: rejectionReason }),
      });
      setToast('Booking rejected with reason recorded.');
      setRejectingBooking(null);
      setRejectionReason('');
      fetchAllBookings();
    } catch (err) {
      setRejectError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  function resetFilters() {
    setStatusFilter('all');
    setDateFilter('');
    setResourceFilter('');
    setUserFilter('');
    setPage(1);
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Manage All Bookings</h2>
          <p>Review employee booking requests, approve slots, or reject with a reason.</p>
        </div>
      </div>

      {toast && <div className="alert alert-success">{toast}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="filters-bar">
        <div className="filter-field">
          <label htmlFor="admin-status">Status</label>
          <select
            id="admin-status"
            className="select"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="admin-date">Date</label>
          <input
            id="admin-date"
            type="date"
            className="input"
            value={dateFilter}
            onChange={(e) => {
              setPage(1);
              setDateFilter(e.target.value);
            }}
          />
        </div>

        <div className="filter-field">
          <label htmlFor="admin-resource">Resource</label>
          <select
            id="admin-resource"
            className="select"
            value={resourceFilter}
            onChange={(e) => {
              setPage(1);
              setResourceFilter(e.target.value);
            }}
          >
            <option value="">All Resources</option>
            {filterOptions.resources.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="admin-user">User</label>
          <select
            id="admin-user"
            className="select"
            value={userFilter}
            onChange={(e) => {
              setPage(1);
              setUserFilter(e.target.value);
            }}
          >
            <option value="">All Users</option>
            {filterOptions.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
        </div>

        <button className="btn btn-secondary" onClick={resetFilters}>
          Reset
        </button>
      </div>

      <div className="panel">
        {loading ? (
          <div className="panel-body">
            <p className="subtext">Loading bookings...</p>
          </div>
        ) : bookings.length === 0 ? (
          <div className="empty-state">
            <h4>No booking requests found</h4>
            <p>Adjust your filters to see matching reservations.</p>
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Requester</th>
                    <th>Resource</th>
                    <th>Meeting Details</th>
                    <th>Date & Time</th>
                    <th>Status</th>
                    <th>Decision / Reason</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <strong>{b.user_name}</strong>
                        <div className="subtext">{b.user_email}</div>
                      </td>
                      <td>
                        <strong>{b.resource_name}</strong>
                        <div className="subtext">
                          {b.attendees_count} / {b.resource_capacity} seats
                        </div>
                      </td>
                      <td>
                        <strong>{b.title}</strong>
                        <div className="subtext">{b.purpose}</div>
                      </td>
                      <td>
                        <div>{b.booking_date}</div>
                        <div className="subtext">
                          {b.start_time} – {b.end_time}
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={b.status} />
                      </td>
                      <td>
                        {b.status === 'rejected' && (
                          <div style={{ color: 'var(--danger)', fontSize: '0.82rem' }}>
                            {b.rejection_reason}
                          </div>
                        )}
                        {b.status === 'cancelled' && (
                          <div className="subtext">
                            {b.cancellation_reason || 'Cancelled by user'}
                          </div>
                        )}
                        {b.status === 'approved' && (
                          <div className="subtext">By {b.reviewed_by_name || 'Admin'}</div>
                        )}
                        {b.status === 'pending' && <span className="subtext">Pending review</span>}
                      </td>
                      <td>
                        {b.status === 'pending' ? (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              className="btn btn-success btn-sm"
                              disabled={actionBusy}
                              onClick={() => handleApprove(b.id)}
                            >
                              <Check size={14} />
                              Approve
                            </button>
                            <button
                              className="btn btn-danger btn-sm"
                              disabled={actionBusy}
                              onClick={() => {
                                setRejectingBooking(b);
                                setRejectionReason('');
                                setRejectError('');
                              }}
                            >
                              <X size={14} />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="subtext">Processed</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={pagination} onPageChange={setPage} />
          </>
        )}
      </div>

      {rejectingBooking && (
        <div className="modal-backdrop" onClick={() => setRejectingBooking(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Reject Booking Request</h3>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setRejectingBooking(null)}
              >
                <X size={16} />
              </button>
            </div>
            <form className="modal-body" onSubmit={handleRejectSubmit}>
              {rejectError && <div className="alert alert-error">{rejectError}</div>}
              <p style={{ marginBottom: 14, fontSize: '0.9rem' }}>
                Rejecting <strong>{rejectingBooking.title}</strong> requested by{' '}
                <strong>{rejectingBooking.user_name}</strong> for{' '}
                <strong>{rejectingBooking.resource_name}</strong>.
              </p>

              <div className="form-group">
                <label htmlFor="rejection-reason">Rejection Reason (Required)</label>
                <textarea
                  id="rejection-reason"
                  className="textarea"
                  rows="3"
                  placeholder="Provide a clear reason for rejecting this request..."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  required
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRejectingBooking(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-danger" disabled={actionBusy}>
                  {actionBusy ? 'Rejecting...' : 'Reject Booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
