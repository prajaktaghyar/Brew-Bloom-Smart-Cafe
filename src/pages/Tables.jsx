import { useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { CATEGORIES } from '../data.js';
import TableCard from '../components/TableCard.jsx';
import { ago } from '../utils.js';

export default function Tables() {
  const { ALL_TABLES, zones, tableState, myTables, ownerName } = useApp();
  const [sel, setSel] = useState(null);
  const [scope, setScope] = useState('mine');
  const list = ALL_TABLES.filter((t) => scope === 'all' || myTables.includes(t.id));
  const s = sel && tableState(sel);
  const selTable = sel && ALL_TABLES.find((t) => t.id === sel);
  return (
    <>
      <div className="filters">
        <button className={'tab' + (scope === 'mine' ? ' on' : '')} onClick={() => setScope('mine')}>My zone</button>
        <button className={'tab' + (scope === 'all' ? ' on' : '')} onClick={() => setScope('all')}>All tables</button>
      </div>
      <div className="legend">
        {[['available', 'Available'], ['pending', 'Pending'], ['progress', 'In progress'], ['done', 'Completed']].map(([k, l]) => <span key={k}><i className={'dot dot-' + k} /> {l}</span>)}
      </div>
      {list.length === 0 && <div className="card empty"><p className="muted">You have no tables yet. Claim a zone first.</p></div>}
      <div className="grid tables">
        {list.map((t) => <TableCard key={t.id} id={t.id} seats={t.seats} {...tableState(t.id)} onClick={() => setSel(t.id)} />)}
      </div>
      {sel && selTable && (
        <div className="card detail">
          <h3>{sel} · {zones.find((z) => z.id === selTable.zoneId)?.name}</h3>
          <p className="muted">Waiter: {ownerName(selTable.zoneId) || 'Unassigned'}</p>
          <p>{s.req ? `${CATEGORIES[s.req.category]?.label || s.req.category} · ${s.req.status} · ${ago(s.req.time)}` : 'No requests yet.'}</p>
          <button className="btn btn-ghost" onClick={() => setSel(null)}>Close</button>
        </div>
      )}
    </>
  );
}
