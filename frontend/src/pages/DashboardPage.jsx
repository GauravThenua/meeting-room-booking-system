import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';

export default function DashboardPage() {
  const { user, isAdmin } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/dashboard')
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <p className="subtext">Loading dashboard...</p>;
  }

  if (error) {
    return <div className="alert alert-error">{error}</div>;
  }

  const userSummary = data?.userSummary || {};
  const adminSummary = data?.adminSummary || {};
  const maxBookings = Math.max(
    1,
    ...(data?.resourceUtilization || []).map((r) => r.total_bookings || 0)
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Welcome, {user?.name}</h2>
          <p>
            {isAdmin
              ? 'Overview of company resources, booking requests, and utilization.'
              : 'Track your meeting room reservations and upcoming schedule.'}
          </p>
        </div>
        <Link to="/resources" className="btn btn-primary">
          Browse & Book Rooms
        </Link>
      </div>

      {isAdmin ? (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div>
                <div className="stat-label">Total Resources</div>
                <div className="stat-value">{adminSummary.total_resources ?? 0}</div>
                <div className="stat-sub">
                  {adminSummary.available_resources ?? 0} active •{' '}
                  {adminSummary.disabled_resources ?? 0} disabled
                </div>
              </div>
              <div className="stat-icon" style={{ background: '#eef2ff', color: '#4f46e5' }}>
                <Building2 size={20} />
              </div>
            </div>

            <div className="stat-card">
              <div>
                <div className="stat-label">Total Bookings</div>
                <div className="stat-value">{adminSummary.total_bookings ?? 0}</div>
                <div className="stat-sub">Across all rooms & users</div>
              </div>
              <div className="stat-icon" style={{ background: '#e0f2fe', color: '#0284c7' }}>
                <CalendarCheck size={20} />
              </div>
            </div>

            <div className="stat-card">
              <div>
                <div className="stat-label">Pending Approval Requests</div>
                <div className="stat-value">{adminSummary.pending_approval_requests ?? 0}</div>
                <div className="stat-sub">Awaiting admin review</div>
              </div>
              <div className="stat-icon" style={{ background: '#fef3c7', color: '#d97706' }}>
                <Clock size={20} />
              </div>
            </div>

            <div className="stat-card">
              <div>
                <div className="stat-label">Approved Bookings</div>
                <div className="stat-value">{adminSummary.approved_bookings ?? 0}</div>
                <div className="stat-sub">
                  {adminSummary.rejected_bookings ?? 0} rejected •{' '}
                  {adminSummary.cancelled_bookings ?? 0} cancelled
                </div>
              </div>
              <div className="stat-icon" style={{ background: '#d1fae5', color: '#059669' }}>
                <CheckCircle2 size={20} />
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <h3>Resource Utilization Overview</h3>
              <Link to="/resources" className="btn btn-secondary btn-sm">
                Manage Resources
              </Link>
            </div>
            {data?.resourceUtilization?.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Resource</th>
                      <th>Status</th>
                      <th>Capacity</th>
                      <th>Approved / Total</th>
                      <th>Approved Hours</th>
                      <th style={{ minWidth: 160 }}>Activity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.resourceUtilization.map((res) => {
                      const pct = Math.round(((res.total_bookings || 0) / maxBookings) * 100);
                      return (
                        <tr key={res.id}>
                          <td>
                            <strong>{res.name}</strong>
                            <div className="subtext">{res.location}</div>
                          </td>
                          <td>
                            <StatusBadge status={res.is_available ? 'available' : 'disabled'} />
                          </td>
                          <td>{res.capacity} seats</td>
                          <td>
                            <strong>{res.approved_bookings}</strong> / {res.total_bookings}
                            {res.pending_bookings > 0 && (
                              <span className="subtext"> ({res.pending_bookings} pending)</span>
                            )}
                          </td>
                          <td>{res.approved_hours} hrs</td>
                          <td>
                            <div className="progress-bar">
                              <div className="progress-fill" style={{ width: `${pct}%` }} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">No resources configured yet.</div>
            )}
          </div>

          <div className="panel">
            <div className="panel-header">
              <h3>Pending Approval Queue</h3>
              <Link to="/admin/bookings?status=pending" className="btn btn-primary btn-sm">
                Review All Requests
              </Link>
            </div>
            {data?.pendingQueue?.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Meeting</th>
                      <th>Requested By</th>
                      <th>Resource</th>
                      <th>Schedule</th>
                      <th>Attendees</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.pendingQueue.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.title}</strong>
                        </td>
                        <td>{item.user_name}</td>
                        <td>{item.resource_name}</td>
                        <td>
                          {item.booking_date}
                          <div className="subtext">
                            {item.start_time} – {item.end_time}
                          </div>
                        </td>
                        <td>{item.attendees_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">
                <h4>All caught up</h4>
                <p>There are no pending booking requests awaiting approval.</p>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div>
                <div className="stat-label">Total Bookings</div>
                <div className="stat-value">{userSummary.total_bookings ?? 0}</div>
                <div className="stat-sub">All time requests</div>
              </div>
              <div className="stat-icon" style={{ background: '#eef2ff', color: '#4f46e5' }}>
                <CalendarCheck size={20} />
              </div>
            </div>

            <div className="stat-card">
              <div>
                <div className="stat-label">Upcoming Bookings</div>
                <div className="stat-value">{userSummary.upcoming_bookings ?? 0}</div>
                <div className="stat-sub">Pending or approved</div>
              </div>
              <div className="stat-icon" style={{ background: '#d1fae5', color: '#059669' }}>
                <CalendarClock size={20} />
              </div>
            </div>

            <div className="stat-card">
              <div>
                <div className="stat-label">Pending Requests</div>
                <div className="stat-value">{userSummary.pending_requests ?? 0}</div>
                <div className="stat-sub">Waiting for admin approval</div>
              </div>
              <div className="stat-icon" style={{ background: '#fef3c7', color: '#d97706' }}>
                <Clock size={20} />
              </div>
            </div>

            <div className="stat-card">
              <div>
                <div className="stat-label">Cancelled Bookings</div>
                <div className="stat-value">{userSummary.cancelled_bookings ?? 0}</div>
                <div className="stat-sub">{userSummary.rejected_bookings ?? 0} rejected</div>
              </div>
              <div className="stat-icon" style={{ background: '#f1f5f9', color: '#475569' }}>
                <XCircle size={20} />
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <h3>Upcoming Schedule</h3>
              <Link to="/my-bookings" className="btn btn-secondary btn-sm">
                View Full History
              </Link>
            </div>
            {data?.upcomingList?.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Meeting Title</th>
                      <th>Resource</th>
                      <th>Date</th>
                      <th>Time</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.upcomingList.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <strong>{b.title}</strong>
                        </td>
                        <td>
                          {b.resource_name}
                          <div className="subtext">{b.resource_location}</div>
                        </td>
                        <td>{b.booking_date}</td>
                        <td>
                          {b.start_time} – {b.end_time}
                        </td>
                        <td>
                          <StatusBadge status={b.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">
                <h4>No upcoming bookings</h4>
                <p>Explore available meeting rooms to schedule your next meeting.</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
