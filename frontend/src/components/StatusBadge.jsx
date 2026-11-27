export default function StatusBadge({ status }) {
  const normalized = (status || '').toLowerCase();
  const classMap = {
    pending: 'badge-pending',
    approved: 'badge-approved',
    rejected: 'badge-rejected',
    cancelled: 'badge-cancelled',
    available: 'badge-available',
    disabled: 'badge-disabled',
  };

  return <span className={`badge ${classMap[normalized] || 'badge-cancelled'}`}>{status}</span>;
}
