import { X } from 'lucide-react';
import { CATEGORIES } from '../data.js';
import { fmtTime } from '../utils.js';

export default function HistoryModal({ r, onClose }) {
  if (!r) return null;
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal card" onClick={(e) => e.stopPropagation()}>
        <div className="panel-head"><strong>{r.table} · {CATEGORIES[r.category].label}</strong>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <ol className="timeline">
          {r.log.map((l, i) => <li key={i}><b>{l.s}</b><span className="muted">{fmtTime(l.t)}</span></li>)}
        </ol>
      </div>
    </div>
  );
}
