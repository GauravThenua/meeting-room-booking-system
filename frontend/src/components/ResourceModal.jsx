import { useState } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../api/client';

const COMMON_FACILITIES = [
  'Projector',
  'Whiteboard',
  'Video Conferencing',
  'TV Display',
  'Audio System',
  'Microphone',
];

// Shared modal for Admins to either Create a new room (POST) or Edit an existing room (PUT),
// depending on whether initialResource is passed.
export default function ResourceModal({ initialResource = null, onClose, onSuccess }) {
  const isEditing = Boolean(initialResource);
  const [name, setName] = useState(initialResource?.name || '');
  const [location, setLocation] = useState(initialResource?.location || '');
  const [capacity, setCapacity] = useState(initialResource?.capacity ? String(initialResource.capacity) : '8');
  const [description, setDescription] = useState(initialResource?.description || '');
  const [facilities, setFacilities] = useState(initialResource?.facilities || []);
  const [customFacility, setCustomFacility] = useState('');
  const [isAvailable, setIsAvailable] = useState(initialResource ? initialResource.is_available : true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function toggleFacility(item) {
    setFacilities((prev) =>
      prev.includes(item) ? prev.filter((f) => f !== item) : [...prev, item]
    );
  }

  function addCustomFacility() {
    const trimmed = customFacility.trim();
    if (trimmed && !facilities.includes(trimmed)) {
      setFacilities((prev) => [...prev, trimmed]);
    }
    setCustomFacility('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const payload = {
        name,
        location,
        capacity: Number(capacity),
        description,
        facilities,
        is_available: isAvailable,
      };

      if (isEditing) {
        await apiRequest(`/resources/${initialResource.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/resources', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      onSuccess();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const allSuggestions = Array.from(new Set([...COMMON_FACILITIES, ...facilities]));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{isEditing ? 'Edit Resource' : 'Add New Resource'}</h3>
          <button className="btn btn-secondary btn-sm" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          {error && <div className="alert alert-error">{error}</div>}

          <div className="form-group">
            <label htmlFor="res-name">Resource Name</label>
            <input
              id="res-name"
              className="input"
              placeholder="e.g., Conference Room B"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="res-location">Location / Building</label>
              <input
                id="res-location"
                className="input"
                placeholder="e.g., Building A - Floor 3"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="res-capacity">Capacity</label>
              <input
                id="res-capacity"
                type="number"
                min="1"
                className="input"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="res-desc">Description</label>
            <textarea
              id="res-desc"
              className="textarea"
              rows="2"
              placeholder="Room equipment, seating layout, or notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>Facilities</label>
            <div className="facility-toggle-group" style={{ marginBottom: 8 }}>
              {allSuggestions.map((item) => (
                <button
                  type="button"
                  key={item}
                  className={`facility-filter-pill ${facilities.includes(item) ? 'selected' : ''}`}
                  onClick={() => toggleFacility(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="input"
                placeholder="Add custom facility..."
                value={customFacility}
                onChange={(e) => setCustomFacility(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomFacility();
                  }
                }}
              />
              <button type="button" className="btn btn-secondary" onClick={addCustomFacility}>
                Add
              </button>
            </div>
          </div>

          <div className="form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <input
              id="res-available"
              type="checkbox"
              checked={isAvailable}
              onChange={(e) => setIsAvailable(e.target.checked)}
              style={{ width: 16, height: 16 }}
            />
            <label htmlFor="res-available" style={{ margin: 0 }}>
              Resource is active and available for booking
            </label>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Resource'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
