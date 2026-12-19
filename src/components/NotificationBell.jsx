import { useState } from 'react';
import { Bell } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { CATEGORIES } from '../data.js';
import { fmtTime } from '../utils.js';

export default function NotificationBell() {
  const { notes, markNotesRead, clearNotes } = useApp();
  const [open, setOpen] = useState(false);
  const unread = notes.filter((n) => !n.read).length;
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) markNotesRead();
  };
  return (
    <div className="bell-wrap">
      <button className="icon-btn" onClick={toggle} aria-label="Notifications">
        <Bell size={20} />
        {unread > 0 && <span className="badge">{unread}</span>}
      </button>
      {open && (
        <div className="panel">
          <div className="panel-head">
            <strong>Notifications</strong>
            <button className="link-btn" onClick={clearNotes}>Clear all</button>
          </div>
          {notes.length === 0 ? <p className="muted pad">No alerts yet. They arrive from the table buttons.</p> :
            notes.map((n) => (
              <div key={n.id} className="note">
                <span className="note-table">{n.table}</span>
                <div>
                  <div>{CATEGORIES[n.category]?.label || n.message || n.category}</div>
                  <small className="muted">
                    {fmtTime(n.time)}{n.waiterId === null ? ' · Unassigned zone' : ''}
                  </small>
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
