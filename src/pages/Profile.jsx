import { LogOut, RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';

export default function Profile() {
  const { user, myZone, logout, resetDemo, myRequests } = useApp();
  const handled = myRequests.filter((r) => r.by === user.name).length;
  return (
    <div className="card profile">
      <div className="avatar avatar-lg">{user.name[0]}</div>
      <h2>{user.name}</h2>
      <p className="muted">@{user.username}</p>
      <dl>
        <dt>Current zone</dt><dd>{myZone ? `${myZone.name} · ${myZone.label}` : 'None'}</dd>
        <dt>Requests handled</dt><dd>{handled}</dd>
      </dl>
      <div className="stack">
        <button className="btn btn-primary" onClick={() => logout(true)}><LogOut size={16} /> Log out and release zone</button>
        <button className="btn btn-ghost" onClick={() => logout(false)}>Log out, keep zone</button>
        <button className="btn btn-ghost" onClick={resetDemo}><RotateCcw size={16} /> Reset demo data</button>
      </div>
    </div>
  );
}
