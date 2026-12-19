import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, Map, Table2, ClipboardList, History, Cpu, UserRound, Menu, X, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import Logo from './Logo.jsx';
import NotificationBell from './NotificationBell.jsx';
import Toasts from './Toasts.jsx';

const NAV = [
  ['/', 'Dashboard', LayoutDashboard],
  ['/zones', 'Zone Management', Map],
  ['/tables', 'Table Management', Table2],
  ['/requests', 'Customer Requests', ClipboardList],
  ['/history', 'Request History', History],
  ['/hardware', 'ESP32 Hardware', Cpu],
  ['/profile', 'Profile / Logout', UserRound],
];

export default function Layout() {
  const [open, setOpen] = useState(false);
  const { user, myZone, deviceOnline, soundEnabled, toggleSound } = useApp();
  const loc = useLocation();
  const title = NAV.find(([p]) => p === loc.pathname)?.[1] || 'Dashboard';
  return (
    <div className="shell">
      <aside className={'sidebar' + (open ? ' open' : '')}>
        <div className="side-top">
          <Logo light />
          <button className="icon-btn only-mobile" onClick={() => setOpen(false)} aria-label="Close menu"><X size={20} /></button>
        </div>
        <nav>
          {NAV.map(([to, label, I]) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)} className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}>
              <I size={19} /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="side-foot">
          <small>{myZone ? `${myZone.name} · ${myZone.label}` : 'No zone claimed'}</small>
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="icon-btn only-mobile" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={22} /></button>
          <h1>{title}</h1>
          <div className="top-actions">
            <span className={'device' + (deviceOnline ? ' on' : '')} title="Backend database & real-time notification stream">
              <span className="device-dot" />
              <span className="hide-sm">{deviceOnline ? 'Backend live' : 'Reconnecting'}</span>
              <span className="only-sm">{deviceOnline ? 'Live' : 'Offline'}</span>
            </span>
            <button
              className="icon-btn"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Mute alert sound' : 'Enable alert sound'}
              title={soundEnabled ? 'Alert sound on' : 'Alert sound muted'}
            >
              {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
            <NotificationBell />
            <div className="avatar" title={user.name}>{user.name[0]}</div>
          </div>
        </header>
        <main className="content"><Outlet /></main>
      </div>
      <Toasts />
    </div>
  );
}
