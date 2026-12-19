import { CATEGORIES, STATUS } from '../data.js';
import { ago } from '../utils.js';
import Icon from './Icon.jsx';

const LABEL = { available: 'Available', pending: 'Request pending', progress: 'In progress', done: 'Completed' };

export default function TableCard({ id, seats, state, req, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={'card table-card st-' + state} onClick={onClick}>
      <div className="tc-head"><span className="tc-id">{id}</span><span className={'dot dot-' + state} title={LABEL[state]} /></div>
      <div className="tc-status">{LABEL[state]}</div>
      <div className="tc-req">
        {req ? <><Icon name={CATEGORIES[req.category].icon} size={15} /> {CATEGORIES[req.category].label}</> : <span className="muted">No active request</span>}
      </div>
      <small className="muted">{req ? `Last request ${ago(req.time)}` : `${seats} seats`}</small>
      {req && req.status === STATUS.DONE && <small className="muted">Resolved</small>}
    </Tag>
  );
}
