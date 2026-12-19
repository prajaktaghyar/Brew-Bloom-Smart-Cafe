import { useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { STATUS } from '../data.js';
import RequestCard from '../components/RequestCard.jsx';
import HistoryModal from '../components/HistoryModal.jsx';
import NoZone from '../components/NoZone.jsx';

const FILTERS = [['all', 'All Requests'], [STATUS.NEW, 'New'], [STATUS.PROGRESS, 'In Progress'], [STATUS.DONE, 'Completed']];

export default function Requests() {
  const { myRequests, myZone } = useApp();
  const [f, setF] = useState('all');
  const [hist, setHist] = useState(null);
  if (!myZone) return <NoZone />;
  const list = myRequests.filter((r) => f === 'all' || r.status === f);
  return (
    <>
      <div className="filters">
        {FILTERS.map(([k, l]) => (
          <button key={k} className={'tab' + (f === k ? ' on' : '')} onClick={() => setF(k)}>
            {l} <span className="count">{k === 'all' ? myRequests.length : myRequests.filter((r) => r.status === k).length}</span>
          </button>
        ))}
      </div>
      {list.length ? <div className="grid reqs">{list.map((r) => <RequestCard key={r.id} r={r} onHistory={setHist} />)}</div> :
        <div className="card empty"><p className="muted">Nothing here yet. Requests appear when a table button is pressed.</p></div>}
      <HistoryModal r={hist} onClose={() => setHist(null)} />
    </>
  );
}
