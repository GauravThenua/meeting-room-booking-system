import { useCallback, useEffect, useState } from 'react';
import { CalendarPlus, Edit3, MapPin, Plus, Power, Search, Users } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import Pagination from '../components/Pagination';
import BookingModal from '../components/BookingModal';
import ResourceModal from '../components/ResourceModal';

export default function ResourcesPage() {
  const { isAdmin } = useAuth();
  const [resources, setResources] = useState([]);
  const [availableFacilities, setAvailableFacilities] = useState([]);
  const [pagination, setPagination] = useState(null);

  const [search, setSearch] = useState('');
  const [minCapacity, setMinCapacity] = useState('');
  const [selectedFacilities, setSelectedFacilities] = useState([]);
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [bookingResource, setBookingResource] = useState(null);
  const [showResourceModal, setShowResourceModal] = useState(false);
  const [editingResource, setEditingResource] = useState(null);

  // Builds query parameters from active search/capacity/facility/availability filters
  // and fetches the current page of resources from GET /api/resources.
  const fetchResources = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '6');
      if (search.trim()) params.set('search', search.trim());
      if (minCapacity) params.set('minCapacity', minCapacity);
      if (selectedFacilities.length > 0) params.set('facilities', selectedFacilities.join(','));
      if (availabilityFilter) params.set('isAvailable', availabilityFilter);

      const data = await apiRequest(`/resources?${params.toString()}`);
      setResources(data.resources);
      setAvailableFacilities(data.availableFacilities || []);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, search, minCapacity, selectedFacilities, availabilityFilter]);

  useEffect(() => {
    fetchResources();
  }, [fetchResources]);

  function toggleFacilityFilter(facility) {
    setPage(1);
    setSelectedFacilities((prev) =>
      prev.includes(facility) ? prev.filter((f) => f !== facility) : [...prev, facility]
    );
  }

  function resetFilters() {
    setSearch('');
    setMinCapacity('');
    setSelectedFacilities([]);
    setAvailabilityFilter('');
    setPage(1);
  }

  async function handleToggleAvailability(resource) {
    try {
      await apiRequest(`/resources/${resource.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ is_available: !resource.is_available }),
      });
      setToast(`${resource.name} has been ${resource.is_available ? 'disabled' : 'enabled'}.`);
      fetchResources();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Resources & Meeting Rooms</h2>
          <p>Search rooms by name, location, capacity, and required facilities.</p>
        </div>
        {isAdmin && (
          <button
            className="btn btn-primary"
            onClick={() => {
              setEditingResource(null);
              setShowResourceModal(true);
            }}
          >
            <Plus size={16} />
            Add Resource
          </button>
        )}
      </div>

      {toast && <div className="alert alert-success">{toast}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="filters-bar">
        <div className="filter-field" style={{ flex: 2 }}>
          <label htmlFor="res-search">Search Name or Location</label>
          <div style={{ position: 'relative' }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              id="res-search"
              type="text"
              className="input"
              style={{ paddingLeft: 34 }}
              placeholder="e.g., Boardroom or Building A"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
            />
          </div>
        </div>

        <div className="filter-field" style={{ maxWidth: 170 }}>
          <label htmlFor="res-min-cap">Min Capacity</label>
          <input
            id="res-min-cap"
            type="number"
            min="1"
            className="input"
            placeholder="Any"
            value={minCapacity}
            onChange={(e) => {
              setPage(1);
              setMinCapacity(e.target.value);
            }}
          />
        </div>

        <div className="filter-field" style={{ maxWidth: 180 }}>
          <label htmlFor="res-avail-filter">Availability</label>
          <select
            id="res-avail-filter"
            className="select"
            value={availabilityFilter}
            onChange={(e) => {
              setPage(1);
              setAvailabilityFilter(e.target.value);
            }}
          >
            <option value="">All Statuses</option>
            <option value="true">Available Only</option>
            <option value="false">Disabled Only</option>
          </select>
        </div>

        <button className="btn btn-secondary" onClick={resetFilters}>
          Reset
        </button>

        {availableFacilities.length > 0 && (
          <div style={{ width: '100%', paddingTop: 4 }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
              Filter by Facilities
            </div>
            <div className="facility-toggle-group">
              {availableFacilities.map((facility) => (
                <button
                  key={facility}
                  type="button"
                  className={`facility-filter-pill ${
                    selectedFacilities.includes(facility) ? 'selected' : ''
                  }`}
                  onClick={() => toggleFacilityFilter(facility)}
                >
                  {facility}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <p className="subtext">Loading resources...</p>
      ) : resources.length === 0 ? (
        <div className="panel empty-state">
          <h4>No matching resources found</h4>
          <p>Try adjusting your search query, capacity, or facility filters.</p>
        </div>
      ) : (
        <>
          <div className="resources-grid">
            {resources.map((res) => (
              <div key={res.id} className="resource-card">
                <div>
                  <div className="resource-card-top">
                    <div className="resource-name">{res.name}</div>
                    <StatusBadge status={res.is_available ? 'available' : 'disabled'} />
                  </div>

                  <div className="resource-meta">
                    <span>
                      <MapPin size={14} /> {res.location}
                    </span>
                    <span>
                      <Users size={14} /> Capacity: {res.capacity}
                    </span>
                  </div>

                  {res.description && <p className="resource-desc">{res.description}</p>}

                  {res.facilities?.length > 0 && (
                    <div className="facilities-list">
                      {res.facilities.map((f) => (
                        <span key={f} className="facility-chip">
                          {f}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="resource-actions">
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={!res.is_available}
                    onClick={() => setBookingResource(res)}
                  >
                    <CalendarPlus size={15} />
                    {res.is_available ? 'Book Room' : 'Unavailable'}
                  </button>

                  {isAdmin && (
                    <>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setEditingResource(res);
                          setShowResourceModal(true);
                        }}
                      >
                        <Edit3 size={14} />
                        Edit
                      </button>

                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleToggleAvailability(res)}
                      >
                        <Power size={14} />
                        {res.is_available ? 'Disable' : 'Enable'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          <Pagination pagination={pagination} onPageChange={setPage} standalone />
        </>
      )}

      {bookingResource && (
        <BookingModal
          resource={bookingResource}
          onClose={() => setBookingResource(null)}
          onSuccess={() => {
            setBookingResource(null);
            setToast('Booking request submitted! Track approval status in My Bookings.');
          }}
        />
      )}

      {showResourceModal && (
        <ResourceModal
          initialResource={editingResource}
          onClose={() => {
            setShowResourceModal(false);
            setEditingResource(null);
          }}
          onSuccess={() => {
            setShowResourceModal(false);
            setEditingResource(null);
            setToast(editingResource ? 'Resource updated successfully.' : 'New resource added.');
            fetchResources();
          }}
        />
      )}
    </div>
  );
}
