import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { ZONES, ALL_TABLES, CATEGORIES, STATUS } from '../data.js';
import { api, getStoredToken, setStoredToken } from '../api.js';
import { createSerialLineParser } from '../../shared/serialParser.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

function playAlertChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.26);
    });
    setTimeout(() => ctx.close().catch(() => {}), 700);
  } catch {
    // ignore audio autoplay restrictions
  }
}

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [waiters, setWaiters] = useState([]);
  const [zones, setZones] = useState(ZONES);
  const [zoneOwners, setZoneOwners] = useState({ z1: null, z2: null, z3: null });
  const [tables, setTables] = useState(ALL_TABLES);
  const [requests, setRequests] = useState([]);
  const [notes, setNotes] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [deviceOnline, setDeviceOnline] = useState(false);
  const [hardware, setHardware] = useState({
    settings: { defaultTable: 'T1', serialPort: '', baudRate: 115200 },
    serial: { supported: false, connected: false, port: null, baudRate: 115200, lastLine: '', lastEvent: null, error: null, ports: [] },
  });
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try { return localStorage.getItem('cafe.sound') !== 'false'; } catch { return true; }
  });

  // Browser Web Serial state
  const [webSerial, setWebSerial] = useState({
    supported: typeof navigator !== 'undefined' && 'serial' in navigator,
    connected: false,
    lastLine: '',
    error: null,
  });
  const webSerialPortRef = useRef(null);
  const webSerialReaderRef = useRef(null);

  const userRef = useRef(user);
  const zoneOwnersRef = useRef(zoneOwners);
  const zonesRef = useRef(zones);
  const soundRef = useRef(soundEnabled);
  const hardwareRef = useRef(hardware);

  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { zoneOwnersRef.current = zoneOwners; }, [zoneOwners]);
  useEffect(() => { zonesRef.current = zones; }, [zones]);
  useEffect(() => { soundRef.current = soundEnabled; }, [soundEnabled]);
  useEffect(() => { hardwareRef.current = hardware; }, [hardware]);

  const toast = useCallback((msg, kind = 'info') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try { localStorage.setItem('cafe.sound', String(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const hydrateFromBackend = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setAuthReady(true);
      return false;
    }
    try {
      const data = await api.getState();
      setUser(data.user);
      setWaiters(data.waiters || []);
      if (data.zones?.length) setZones(data.zones);
      if (data.zoneOwners) setZoneOwners(data.zoneOwners);
      if (data.tables?.length) setTables(data.tables);
      setRequests(data.requests || []);
      setNotes(data.notifications || []);
      if (data.hardware) setHardware(data.hardware);
      setDeviceOnline(true);
      setAuthReady(true);
      return true;
    } catch (err) {
      if (err.status === 401) {
        setStoredToken(null);
        setUser(null);
      }
      setAuthReady(true);
      return false;
    }
  }, []);

  useEffect(() => {
    hydrateFromBackend();
  }, [hydrateFromBackend]);

  // Real-time SSE stream + fallback status refresh
  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    let es;
    try {
      es = new EventSource('/api/events');
      es.addEventListener('connected', () => {
        if (alive) setDeviceOnline(true);
      });
      es.addEventListener('request:created', (e) => {
        if (!alive) return;
        const payload = JSON.parse(e.data);
        const req = payload.request;
        const note = payload.notification;
        if (!req) return;

        setRequests((prev) => (prev.some((x) => x.id === req.id) ? prev : [req, ...prev]));

        const currentUser = userRef.current;
        const currentZones = zonesRef.current;
        const currentOwners = zoneOwnersRef.current;
        const myZoneId = currentUser ? Object.keys(currentOwners).find((z) => currentOwners[z] === currentUser.id) : null;
        const myTables = myZoneId ? (currentZones.find((z) => z.id === myZoneId)?.tables || []) : [];

        const isForMe = myTables.includes(req.table)
          || (note && note.waiterId === currentUser?.id)
          || (note && note.waiterId === null);

        if (isForMe) {
          if (note) {
            setNotes((prev) => (prev.some((x) => x.id === note.id) ? prev : [note, ...prev].slice(0, 30)));
          }
          const label = CATEGORIES[req.category]?.label || req.category;
          const suffix = note?.waiterId === null && !myTables.includes(req.table) ? ' (Unassigned zone)' : '';
          toast(`${req.table}: ${label}${suffix}`, 'alert');
          if (soundRef.current) playAlertChime();
        }
      });

      es.addEventListener('request:updated', (e) => {
        if (!alive) return;
        const { request: updated } = JSON.parse(e.data);
        if (!updated) return;
        setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      });

      es.addEventListener('zones:updated', (e) => {
        if (!alive) return;
        const payload = JSON.parse(e.data);
        if (payload.zones) setZones(payload.zones);
        if (payload.zoneOwners) setZoneOwners(payload.zoneOwners);
      });

      es.addEventListener('hardware:status', (e) => {
        if (!alive) return;
        const payload = JSON.parse(e.data);
        setHardware((prev) => ({
          settings: payload.settings || prev.settings,
          serial: payload.serial || prev.serial,
        }));
      });

      es.addEventListener('state:reset', (e) => {
        if (!alive) return;
        const payload = JSON.parse(e.data);
        if (payload.zones) setZones(payload.zones);
        if (payload.zoneOwners) setZoneOwners(payload.zoneOwners);
        setRequests(payload.requests || []);
        setNotes([]);
      });

      es.onerror = () => {
        if (alive) setDeviceOnline(false);
      };
    } catch {
      setDeviceOnline(false);
    }

    const pollTimer = setInterval(async () => {
      try {
        const data = await api.getState();
        if (!alive) return;
        setDeviceOnline(true);
        if (data.zones?.length) setZones(data.zones);
        if (data.zoneOwners) setZoneOwners(data.zoneOwners);
        setRequests(data.requests || []);
        setNotes(data.notifications || []);
        if (data.hardware) setHardware(data.hardware);
      } catch {
        if (alive) setDeviceOnline(false);
      }
    }, 5000);

    return () => {
      alive = false;
      clearInterval(pollTimer);
      if (es) es.close();
    };
  }, [user?.id, toast]);

  const login = async (username, password) => {
    try {
      const res = await api.login(username, password);
      setStoredToken(res.token);
      await hydrateFromBackend();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message || 'Username or password is incorrect.' };
    }
  };

  const logout = async (releaseCurrentZone = false) => {
    try {
      await api.logout(releaseCurrentZone);
    } catch {
      // ignore logout network errors
    }
    setStoredToken(null);
    setUser(null);
    setRequests([]);
    setNotes([]);
  };

  const myZoneId = user ? Object.keys(zoneOwners).find((z) => zoneOwners[z] === user.id) : null;
  const myZone = zones.find((z) => z.id === myZoneId) || null;
  const ownerName = (zid) => {
    const ownerId = zoneOwners[zid];
    if (!ownerId) return null;
    return waiters.find((w) => w.id === ownerId)?.name || zones.find((z) => z.id === zid)?.ownerName || null;
  };

  const claimZone = async (zid) => {
    try {
      const res = await api.claimZone(zid);
      if (res.zones) setZones(res.zones);
      if (res.zoneOwners) setZoneOwners(res.zoneOwners);
      toast(`You claimed ${zones.find((z) => z.id === zid)?.name || zid}`, 'success');
    } catch (err) {
      toast(err.message, 'warn');
    }
  };

  const releaseZone = async (zid) => {
    try {
      const res = await api.releaseZone(zid);
      if (res.zones) setZones(res.zones);
      if (res.zoneOwners) setZoneOwners(res.zoneOwners);
      toast(`${zones.find((z) => z.id === zid)?.name || zid} released`, 'info');
    } catch (err) {
      toast(err.message, 'warn');
    }
  };

  const forceOwner = async (zid, wid) => {
    try {
      const res = await api.assignZone(zid, wid);
      if (res.zones) setZones(res.zones);
      if (res.zoneOwners) setZoneOwners(res.zoneOwners);
    } catch (err) {
      toast(err.message, 'warn');
    }
  };

  const acknowledge = async (id) => {
    try {
      const res = await api.ackRequest(id);
      if (res.request) setRequests((rs) => rs.map((r) => (r.id === id ? res.request : r)));
      toast('Request acknowledged', 'success');
    } catch (err) {
      toast(err.message, 'warn');
    }
  };

  const start = async (id) => {
    try {
      const res = await api.startRequest(id);
      if (res.request) setRequests((rs) => rs.map((r) => (r.id === id ? res.request : r)));
      toast('Marked in progress', 'info');
    } catch (err) {
      toast(err.message, 'warn');
    }
  };

  const complete = async (id) => {
    try {
      const res = await api.completeRequest(id);
      if (res.request) setRequests((rs) => rs.map((r) => (r.id === id ? res.request : r)));
      toast('Request completed', 'success');
    } catch (err) {
      toast(err.message, 'warn');
    }
  };

  const myTables = myZone ? myZone.tables : [];
  const myRequests = requests
    .filter((r) => myTables.includes(r.table))
    .sort((a, b) => new Date(b.time) - new Date(a.time));

  const markNotesRead = async () => {
    setNotes((n) => n.map((x) => ({ ...x, read: true })));
    try { await api.markNotificationsRead(); } catch { /* ignore */ }
  };

  const clearNotes = async () => {
    setNotes([]);
    try { await api.clearNotifications(); } catch { /* ignore */ }
  };

  const tableState = (tid) => {
    const latest = requests.filter((r) => r.table === tid).sort((a, b) => new Date(b.time) - new Date(a.time));
    const active = latest.find((r) => r.status !== STATUS.DONE);
    if (active) return { req: active, state: active.status === STATUS.NEW ? 'pending' : 'progress' };
    if (latest[0]) return { req: latest[0], state: 'done' };
    return { req: null, state: 'available' };
  };

  const updateHardwareConfig = async (cfg) => {
    try {
      const res = await api.updateHardwareConfig(cfg);
      setHardware({ settings: res.settings, serial: res.serial });
      toast('Hardware settings saved', 'success');
      return true;
    } catch (err) {
      toast(err.message, 'warn');
      return false;
    }
  };

  const connectSerialPort = async (port, baudRate = 115200) => {
    try {
      const res = await api.connectSerial(port, baudRate);
      setHardware({ settings: res.settings, serial: res.serial });
      toast(`Connected to ESP32 on ${port}`, 'success');
      return true;
    } catch (err) {
      toast(err.message, 'warn');
      return false;
    }
  };

  const disconnectSerialPort = async () => {
    try {
      const res = await api.disconnectSerial();
      setHardware({ settings: res.settings, serial: res.serial });
      toast('Serial bridge disconnected', 'info');
    } catch (err) {
      toast(err.message, 'warn');
    }
  };

  const refreshHardwareStatus = async () => {
    try {
      const res = await api.getHardwareStatus();
      setHardware({ settings: res.settings, serial: res.serial });
    } catch {
      // ignore
    }
  };

  const simulateHardwarePress = async (table, category) => {
    try {
      const res = await api.simulatePress(table, category);
      if (res.duplicate) {
        toast(`${table}: ${CATEGORIES[category]?.label || category} is already open`, 'warn');
      }
      return res;
    } catch (err) {
      toast(err.message, 'warn');
      return null;
    }
  };

  // Browser Web Serial API connection (direct USB in Chrome/Edge)
  const disconnectWebSerial = useCallback(async () => {
    try {
      if (webSerialReaderRef.current) {
        await webSerialReaderRef.current.cancel().catch(() => {});
        webSerialReaderRef.current = null;
      }
      if (webSerialPortRef.current) {
        await webSerialPortRef.current.close().catch(() => {});
        webSerialPortRef.current = null;
      }
    } finally {
      setWebSerial((prev) => ({ ...prev, connected: false }));
    }
  }, []);

  const connectWebSerial = useCallback(async () => {
    if (typeof navigator === 'undefined' || !('serial' in navigator)) {
      toast('Web Serial requires Chrome or Edge over localhost/HTTPS', 'warn');
      return;
    }
    try {
      const port = await navigator.serial.requestPort();
      const baudRate = hardwareRef.current.settings?.baudRate || 115200;
      await port.open({ baudRate });
      webSerialPortRef.current = port;
      setWebSerial((prev) => ({ ...prev, connected: true, error: null }));
      toast('Browser USB connected to ESP32', 'success');

      const parser = createSerialLineParser({
        defaultTable: hardwareRef.current.settings?.defaultTable || 'T1',
      });

      const decoder = new TextDecoderStream();
      port.readable.pipeTo(decoder.writable).catch(() => {});
      const reader = decoder.readable.getReader();
      webSerialReaderRef.current = reader;

      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        buffer += value;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line) continue;
          setWebSerial((prev) => ({ ...prev, lastLine: line }));
          parser.setDefaultTable(hardwareRef.current.settings?.defaultTable || 'T1');
          const events = parser.parseLine(line);
          for (const ev of events) {
            api.sendHardwareRequest({
              table: ev.table,
              category: ev.category,
              source: 'web-serial',
            }).catch(() => {});
          }
        }
      }
    } catch (err) {
      if (err?.name !== 'NotFoundError') {
        setWebSerial((prev) => ({ ...prev, error: err?.message || 'USB connection failed' }));
        toast(err?.message || 'USB connection failed', 'warn');
      }
    } finally {
      await disconnectWebSerial();
    }
  }, [disconnectWebSerial, toast]);

  const resetDemo = async () => {
    try {
      await api.resetDemo();
      toast('Database reset to demo defaults', 'info');
      await hydrateFromBackend();
    } catch (err) {
      toast(err.message, 'warn');
    }
  };

  return (
    <Ctx.Provider value={{
      user, authReady, waiters, login, logout,
      zones, zoneOwners, myZone, myZoneId, ownerName, claimZone, releaseZone, forceOwner,
      requests, myRequests, myTables, acknowledge, start, complete,
      deviceOnline, notes, markNotesRead, clearNotes,
      toasts, toast, tableState, resetDemo,
      ALL_TABLES: tables,
      hardware, updateHardwareConfig, connectSerialPort, disconnectSerialPort, refreshHardwareStatus, simulateHardwarePress,
      webSerial, connectWebSerial, disconnectWebSerial,
      soundEnabled, toggleSound,
    }}>
      {children}
    </Ctx.Provider>
  );
}
