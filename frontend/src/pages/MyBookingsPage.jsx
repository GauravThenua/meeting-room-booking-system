import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { apiRequest } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import Pagination from '../components/Pagination';

function getTodayDateString() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

export default function MyBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [cancellingBooking, setCancellingBooking] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  const fetchMyBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '8');
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (dateFilter) params.set('date', dateFilter);

      const data = await apiRequest(`/bookings/my?${params.toString()}`);
      setBookings(data.bookings);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, dateFilter]);

  useEffect(() => {
    fetchMyBookings();
  }, [fetchMyBookings]);

  // Only pending or approved bookings whose date/end time has not yet passed can be cancelled.
  function canCancel(booking) {
    if (!['pending', 'approved'].includes(booking.status)) return false;
    const today = getTodayDateString();
    if (booking.booking_date > today) return true;
    if (booking.booking_date < today) return false;
    const now = new Date();
    const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    return booking.end_time > currentHHMM;
  }

  // Sends PATCH /api/bookings/:id/cancel with an optional user reason and refreshes the list.
  async function handleConfirmCancel(e) {
    e.preventDefault();
    if (!cancellingBooking) return;

    setCancelSubmitting(true);
    setCancelError('');
    try {
      await apiRequest(`/bookings/${cancellingBooking.id}/cancel`, {
        method: 'PATCH',
        body: JSON.stringify({ cancellation_reason: cancelReason }),
      });
      setToast('Booking cancelled successfully.');
      setCancellingBooking(null);
      setCancelReason('');
      fetchMyBookings();
    } catch (err) {
      setCancelError(err.message);
    } finally {
      setCancelSubmitting(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>My Bookings & History</h2>
          <p>View reservation statuses, approval details, and manage upcoming bookings.</p>
        </div>
        <Link to="/resources" className="btn btn-primary">
          New Booking
        </Link>
      </div>

      {toast && <div className="alert alert-success">{toast}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="filters-bar">
        <div className="filter-field" style={{ maxWidth: 220 }}>
          <label htmlFor="my-status-filter">Status</label>
          <select
            id="my-status-filter"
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

        <div className="filter-field" style={{ maxWidth: 220 }}>
          <label htmlFor="my-date-filter">Booking Date</label>
          <input
            id="my-date-filter"
            type="date"
            className="input"
            value={dateFilter}
            onChange={(e) => {
              setPage(1);
              setDateFilter(e.target.value);
            }}
          />
        </div>

        <button
          className="btn btn-secondary"
          onClick={() => {
            setStatusFilter('all');
            setDateFilter('');
            setPage(1);
          }}
        >
          Reset
        </button>
      </div>

      <div className="panel">
        {loading ? (
          <div className="panel-body">
            <p className="subtext">Loading booking history...</p>
          </div>
        ) : bookings.length === 0 ? (
          <div className="empty-state">
            <h4>No bookings found</h4>
            <p>You have no booking records matching the selected filters.</p>
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Resource</th>
                    <th>Meeting Title</th>
                    <th>Booking Date & Time</th>
                    <th>Status</th>
                    <th>Created Date</th>
                    <th>Approval / Rejection Details</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <strong>{b.resource_name}</strong>
                        <div className="subtext">{b.resource_location}</div>
                      </td>
                      <td>
                        <strong>{b.title}</strong>
                        <div className="subtext">
                          {b.purpose} ({b.attendees_count} attendees)
                        </div>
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
                      <td>{new Date(b.created_at).toLocaleDateString()}</td>
                      <td>
                        {b.status === 'pending' && <span className="subtext">Awaiting admin review</span>}
                        {b.status === 'approved' && (
                          <div className="subtext">
                            Approved by <strong>{b.reviewed_by_name || 'Admin'}</strong>
                            {b.reviewed_at && ` on ${new Date(b.reviewed_at).toLocaleDateString()}`}
                          </div>
                        )}
                        {b.status === 'rejected' && (
                          <div>
                            <div style={{ color: 'var(--danger)', fontWeight: 600, fontSize: '0.82rem' }}>
                              Reason: {b.rejection_reason}
                            </div>
                            <div className="subtext">
                              Reviewed by {b.reviewed_by_name || 'Admin'}
                            </div>
                          </div>
                        )}
                        {b.status === 'cancelled' && (
                          <div className="subtext">
                            Reason: {b.cancellation_reason || 'Cancelled by user'}
                          </div>
                        )}
                      </td>
                      <td>
                        {canCancel(b) ? (
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setCancellingBooking(b);
                              setCancelReason('');
                              setCancelError('');
                            }}
                          >
                            Cancel
                          </button>
                        ) : (
                          <span className="subtext">—</span>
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

      {cancellingBooking && (
        <div className="modal-backdrop" onClick={() => setCancellingBooking(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Cancel Booking</h3>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setCancellingBooking(null)}
              >
                <X size={16} />
              </button>
            </div>
            <form className="modal-body" onSubmit={handleConfirmCancel}>
              {cancelError && <div className="alert alert-error">{cancelError}</div>}
              <p style={{ marginBottom: 14, fontSize: '0.9rem' }}>
                Are you sure you want to cancel <strong>{cancellingBooking.title}</strong> in{' '}
                <strong>{cancellingBooking.resource_name}</strong> on{' '}
                <strong>{cancellingBooking.booking_date}</strong>?
              </p>

              <div className="form-group">
                <label htmlFor="cancel-reason">Cancellation Reason (Optional)</label>
                <textarea
                  id="cancel-reason"
                  className="textarea"
                  rows="2"
                  placeholder="e.g., Meeting rescheduled"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCancellingBooking(null)}
                >
                  Keep Booking
                </button>
                <button type="submit" className="btn btn-danger" disabled={cancelSubmitting}>
                  {cancelSubmitting ? 'Cancelling...' : 'Confirm Cancellation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
