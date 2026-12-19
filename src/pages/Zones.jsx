import { useApp } from '../context/AppContext.jsx';
import { WAITERS } from '../data.js';
import { Lock, Unlock } from 'lucide-react';

export default function Zones() {
  const { user, zones, zoneOwners, ownerName, myZoneId, claimZone, releaseZone, forceOwner } = useApp();
  return (
    <>
      <p className="muted">One waiter per zone, and one zone per waiter. Release yours to let a colleague take it.</p>
      <div className="grid zones">
        {zones.map((z) => {
          const owner = zoneOwners[z.id];
          const mine = owner === user.id;
          const status = !owner ? 'available' : mine ? 'mine' : 'occupied';
          return (
            <div key={z.id} className={'card zone zone-' + status}>
              <div className="zone-head">
                <div><h3>{z.name}</h3><small className="muted">{z.label}</small></div>
                <span className={'pill pill-' + (owner ? (mine ? 'progress' : 'new') : 'avail')}>
                  {!owner ? 'Available' : mine ? 'Yours' : 'Occupied'}
                </span>
              </div>
              <div className="chips">{z.tables.map((t) => <span key={t} className="chip">{t}</span>)}</div>
              <div className="zone-owner">{owner ? <>Assigned to <b>{ownerName(z.id)}</b></> : <span className="muted">No waiter assigned</span>}</div>
              {mine ? <button className="btn btn-ghost btn-block" onClick={() => releaseZone(z.id)}><Unlock size={16} /> Release zone</button> :
                <button className="btn btn-primary btn-block" disabled={!!owner || !!myZoneId} onClick={() => claimZone(z.id)}>
                  <Lock size={16} /> {owner ? 'Occupied' : myZoneId ? 'Release your zone first' : 'Claim zone'}
                </button>}
            </div>
          );
        })}
      </div>
      <div className="card demo-tools">
        <h3>Demo: act as another waiter</h3>
        <p className="muted">Simulates colleagues claiming or freeing zones in the database, so you can test conflicts without a second browser.</p>
        <div className="chips">
          {zones.map((z) => {
            const owner = zoneOwners[z.id];
            if (owner === user.id) return null;
            const other = WAITERS.find((w) => w.id !== user.id && w.id !== owner && !Object.values(zoneOwners).includes(w.id));
            return owner
              ? <button key={z.id} className="btn btn-ghost" onClick={() => forceOwner(z.id, null)}>Free {z.name} ({ownerName(z.id)})</button>
              : other && <button key={z.id} className="btn btn-ghost" onClick={() => forceOwner(z.id, other.id)}>{other.name.split(' ')[0]} takes {z.name}</button>;
          })}
        </div>
      </div>
    </>
  );
}
