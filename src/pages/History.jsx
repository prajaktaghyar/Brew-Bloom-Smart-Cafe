import { useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { CATEGORIES, STATUS } from '../data.js';
import { fmtTime } from '../utils.js';
import { statusClass } from '../components/RequestCard.jsx';
import HistoryModal from '../components/HistoryModal.jsx';
import NoZone from '../components/NoZone.jsx';

export default function History() {
  const { myRequests, myZone } = useApp();
  const [hist, setHist] = useState(null);
  if (!myZone) return <NoZone />;
  const done = myRequests.filter((r) => r.status === STATUS.DONE);
  return (
    <>
      <p className="muted">{done.length} completed requests in {myZone.name}</p>
      {done.length === 0 && <div className="card empty"><p className="muted">Completed requests will be listed here.</p></div>}
      <div className="list">
        {done.map((r) => {
          const end = r.log[r.log.length - 1].t;
          return (
            <button key={r.id} className="card row" onClick={() => setHist(r)}>
              <span className="req-table">{r.table}</span>
              <span className="grow">{CATEGORIES[r.category].label}<small className="muted block">Requested {fmtTime(r.time)} · Done {fmtTime(end)}{r.by ? ` · ${r.by}` : ''}</small></span>
              <span className={'pill pill-' + statusClass(r.status)}>{r.status}</span>
            </button>
          );
        })}
      </div>
      <HistoryModal r={hist} onClose={() => setHist(null)} />
    </>
  );
}
