import { useState } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../api/client';

function getTodayDateString() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

export default function BookingModal({ resource, resourcesList = [], onClose, onSuccess }) {
  const availableResources = resourcesList.filter((r) => r.is_available);
  const [resourceId, setResourceId] = useState(
    resource?.id ? String(resource.id) : availableResources[0]?.id ? String(availableResources[0].id) : ''
  );
  const [bookingDate, setBookingDate] = useState(getTodayDateString());
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState('');
  const [attendeesCount, setAttendeesCount] = useState('2');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedResource =
    resource && String(resource.id) === resourceId
      ? resource
      : availableResources.find((r) => String(r.id) === resourceId);

  // Performs quick client-side checks (time order & capacity) before calling POST /api/bookings.
  // Note: the backend still enforces all rules securely inside a DB transaction.
  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!resourceId) {
      setError('Please select a resource.');
      return;
    }
    if (startTime >= endTime) {
      setError('End time must be after start time.');
      return;
    }
    if (selectedResource && Number(attendeesCount) > selectedResource.capacity) {
      setError(`Attendees cannot exceed room capacity (${selectedResource.capacity}).`);
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          resource_id: Number(resourceId),
          booking_date: bookingDate,
          start_time: startTime,
          end_time: endTime,
          title,
          purpose,
          attendees_count: Number(attendeesCount),
        }),
      });
      onSuccess();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Request Room Booking</h3>
          <button className="btn btn-secondary btn-sm" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          {error && <div className="alert alert-error">{error}</div>}

          <div className="form-group">
            <label htmlFor="booking-resource">Resource</label>
            {resource ? (
              <input
                id="booking-resource"
                className="input"
                value={`${resource.name} (${resource.location} • Cap: ${resource.capacity})`}
                disabled
              />
            ) : (
              <select
                id="booking-resource"
                className="select"
                value={resourceId}
                onChange={(e) => setResourceId(e.target.value)}
                required
              >
                <option value="">Select an available room...</option>
                {availableResources.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} — {r.location} (Cap: {r.capacity})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="booking-date">Booking Date</label>
              <input
                id="booking-date"
                type="date"
                className="input"
                min={getTodayDateString()}
                value={bookingDate}
                onChange={(e) => setBookingDate(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="booking-attendees">
                Attendees {selectedResource ? `(Max ${selectedResource.capacity})` : ''}
              </label>
              <input
                id="booking-attendees"
                type="number"
                min="1"
                max={selectedResource?.capacity || undefined}
                className="input"
                value={attendeesCount}
                onChange={(e) => setAttendeesCount(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="booking-start">Start Time</label>
              <input
                id="booking-start"
                type="time"
                className="input"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="booking-end">End Time</label>
              <input
                id="booking-end"
                type="time"
                className="input"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="booking-title">Meeting Title</label>
            <input
              id="booking-title"
              type="text"
              className="input"
              placeholder="e.g., Q4 Architecture Sync"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="booking-purpose">Purpose / Agenda</label>
            <textarea
              id="booking-purpose"
              className="textarea"
              rows="3"
              placeholder="Briefly describe the meeting agenda..."
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              required
            />
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Booking Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
