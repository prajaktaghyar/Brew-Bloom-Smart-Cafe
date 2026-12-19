import Icon from './Icon.jsx';
export default function StatCard({ icon, label, value, tone = 'green' }) {
  return (
    <div className={'card stat stat-' + tone}>
      <span className="stat-icon"><Icon name={icon} size={20} /></span>
      <div><div className="stat-value">{value}</div><div className="muted">{label}</div></div>
    </div>
  );
}
