import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { STATUS, ALL_TABLES } from '../data.js';
import StatCard from '../components/StatCard.jsx';
import TableCard from '../components/TableCard.jsx';
import RequestCard from '../components/RequestCard.jsx';
import HistoryModal from '../components/HistoryModal.jsx';
import NoZone from '../components/NoZone.jsx';

export default function Dashboard() {
  const { user, myZone, myTables, myRequests, tableState } = useApp();
  const [hist, setHist] = useState(null);
  const pending = myRequests.filter((r) => r.status === STATUS.NEW).length;
  const prog = myRequests.filter((r) => r.status === STATUS.PROGRESS).length;
  const done = myRequests.filter((r) => r.status === STATUS.DONE).length;
  const live = myRequests.filter((r) => r.status !== STATUS.DONE).slice(0, 3);
  return (
    <>
      <h2 className="greet">Good to see you, {user.name.split(' ')[0]}</h2>
      <p className="muted">{myZone ? `${myZone.name} · ${myZone.label}` : 'You have not claimed a zone yet.'}</p>
      <div className="grid stats">
        <StatCard icon="LayoutGrid" label="Tables assigned" value={myTables.length} />
        <StatCard icon="BellRing" label="Active requests" value={pending + prog} tone="orange" />
        <StatCard icon="Clock" label="Pending requests" value={pending} tone="gold" />
        <StatCard icon="CheckCheck" label="Completed requests" value={done} tone="grey" />
      </div>
      {!myZone ? <NoZone /> : (
        <>
          <div className="sec-head"><h3>Table overview</h3><Link to="/tables" className="link-btn">All tables</Link></div>
          <div className="grid tables">
            {myTables.map((t) => <TableCard key={t} id={t} seats={ALL_TABLES.find((x) => x.id === t).seats} {...tableState(t)} />)}
          </div>
          <div className="sec-head"><h3>Needs attention</h3><Link to="/requests" className="link-btn">All requests</Link></div>
          {live.length ? <div className="grid reqs">{live.map((r) => <RequestCard key={r.id} r={r} onHistory={setHist} />)}</div> :
            <div className="card empty"><p className="muted">All clear. New calls will show up here.</p></div>}
        </>
      )}
      <HistoryModal r={hist} onClose={() => setHist(null)} />
    </>
  );
}
