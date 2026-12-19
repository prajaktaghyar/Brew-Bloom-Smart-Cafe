import { CATEGORIES, STATUS } from '../data.js';
import { fmtTime, ago } from '../utils.js';
import { useApp } from '../context/AppContext.jsx';
import { CheckCheck, Eye, Play, CheckCircle2 } from 'lucide-react';
import Icon from './Icon.jsx';

export const statusClass = (s) => (s === STATUS.NEW ? 'new' : s === STATUS.PROGRESS ? 'progress' : 'done');

export default function RequestCard({ r, onHistory }) {
  const { acknowledge, start, complete } = useApp();
  const c = CATEGORIES[r.category];
  return (
    <article className={'card req req-' + statusClass(r.status)}>
      <div className="req-top">
        <span className="req-table">{r.table}</span>
        <span className={'pill pill-' + statusClass(r.status)}>{r.status}</span>
      </div>
      <div className="req-cat"><Icon name={c.icon} /> {c.label}</div>
      <small className="muted">{fmtTime(r.time)} · {ago(r.time)}{r.by ? ` · ${r.by}` : ''}</small>
      <div className="req-actions">
        {r.status === STATUS.NEW && !r.ack && <button className="btn btn-ghost" onClick={() => acknowledge(r.id)}><CheckCheck size={16} /> Acknowledge</button>}
        {r.status === STATUS.NEW && r.ack && <span className="ack"><CheckCheck size={15} /> Acknowledged</span>}
        {r.status === STATUS.NEW && <button className="btn btn-primary" onClick={() => start(r.id)}><Play size={16} /> Start</button>}
        {r.status === STATUS.PROGRESS && <button className="btn btn-primary" onClick={() => complete(r.id)}><CheckCircle2 size={16} /> Complete</button>}
        <button className="btn btn-ghost" onClick={() => onHistory(r)}><Eye size={16} /> History</button>
      </div>
    </article>
  );
}
