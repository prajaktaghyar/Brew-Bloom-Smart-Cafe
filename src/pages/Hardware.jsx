import { useState, useEffect } from 'react';
import { Usb, Wifi, Radio, RefreshCw, Play, Plug, Unplug, Bell, Receipt, UserCog, ChefHat, Droplets, Utensils } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';

const ESP_BUTTONS = [
  { key: 'waiter', label: 'Waiter', pin: 'GPIO 18', icon: Bell },
  { key: 'bill', label: 'Bill', pin: 'GPIO 19', icon: Receipt },
  { key: 'manager', label: 'Manager', pin: 'GPIO 21', icon: UserCog },
  { key: 'food', label: 'Food', pin: 'GPIO 22', icon: ChefHat },
  { key: 'water', label: 'Water', pin: 'Optional', icon: Droplets },
  { key: 'cutlery', label: 'Cutlery', pin: 'Optional', icon: Utensils },
];

export default function Hardware() {
  const {
    ALL_TABLES,
    zones,
    ownerName,
    hardware,
    updateHardwareConfig,
    connectSerialPort,
    disconnectSerialPort,
    refreshHardwareStatus,
    simulateHardwarePress,
    webSerial,
    connectWebSerial,
    disconnectWebSerial,
  } = useApp();

  const [selectedTable, setSelectedTable] = useState(hardware.settings?.defaultTable || 'T1');
  const [selectedPort, setSelectedPort] = useState(hardware.serial?.port || hardware.settings?.serialPort || '');
  const [baudRate, setBaudRate] = useState(String(hardware.settings?.baudRate || 115200));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    refreshHardwareStatus();
  }, []);

  useEffect(() => {
    if (hardware.settings?.defaultTable) setSelectedTable(hardware.settings.defaultTable);
    if (hardware.serial?.port) setSelectedPort(hardware.serial.port);
    else if (hardware.serial?.ports?.length && !selectedPort) setSelectedPort(hardware.serial.ports[0]);
  }, [hardware.settings?.defaultTable, hardware.serial?.port, hardware.serial?.ports]);

  const tableObj = ALL_TABLES.find((t) => t.id === selectedTable);
  const tableZone = tableObj ? zones.find((z) => z.id === tableObj.zoneId) : null;
  const assignedWaiter = tableZone ? ownerName(tableZone.id) : null;

  const saveDefaultTable = async (tableId) => {
    setSelectedTable(tableId);
    await updateHardwareConfig({ defaultTable: tableId, baudRate: Number(baudRate) || 115200 });
  };

  const handleBackendConnect = async () => {
    if (!selectedPort) return;
    setBusy(true);
    await connectSerialPort(selectedPort, Number(baudRate) || 115200);
    setBusy(false);
  };

  const serialConnected = Boolean(hardware.serial?.connected);
  const ports = hardware.serial?.ports || [];

  return (
    <>
      <p className="muted">
        Connect your ESP32 over USB Serial or Wi-Fi. When a customer presses a physical button, the alert is saved to SQLite and sent to that table&apos;s zone waiter.
      </p>

      <div className="grid zones">
        <div className="card hw-card">
          <div className="zone-head">
            <div>
              <h3>Active Hardware Table</h3>
              <small className="muted">Which table this ESP32 unit represents</small>
            </div>
            <span className={'pill ' + (assignedWaiter ? 'pill-progress' : 'pill-new')}>
              {assignedWaiter ? `Waiter: ${assignedWaiter}` : 'Zone unassigned'}
            </span>
          </div>

          <label className="field">
            <span>Assigned Table</span>
            <select value={selectedTable} onChange={(e) => saveDefaultTable(e.target.value)}>
              {ALL_TABLES.map((t) => {
                const z = zones.find((zn) => zn.id === t.zoneId);
                return (
                  <option key={t.id} value={t.id}>
                    {t.id} ({z?.name} · {ownerName(t.zoneId) || 'Unassigned'})
                  </option>
                );
              })}
            </select>
          </label>

          <p className="muted">
            {tableZone ? `${selectedTable} belongs to ${tableZone.name} (${tableZone.label}). ` : ''}
            {assignedWaiter
              ? `Clicking WAITER will notify ${assignedWaiter}.`
              : `Claim ${tableZone?.name || 'this zone'} in Zone Management so the waiter receives alerts.`}
          </p>
        </div>

        <div className="card hw-card">
          <div className="zone-head">
            <div>
              <h3>Backend USB Serial Bridge</h3>
              <small className="muted">Works with your existing ESP32 Serial.print sketch</small>
            </div>
            <span className={'pill ' + (serialConnected ? 'pill-avail' : 'pill-done')}>
              {serialConnected ? `Connected (${hardware.serial.port})` : 'Disconnected'}
            </span>
          </div>

          <div className="hw-row">
            <label className="field grow">
              <span>COM Port</span>
              <select value={selectedPort} onChange={(e) => setSelectedPort(e.target.value)} disabled={serialConnected}>
                {ports.length === 0 ? (
                  <option value="">No COM port detected</option>
                ) : (
                  ports.map((p) => <option key={p} value={p}>{p}</option>)
                )}
              </select>
            </label>
            <button className="btn btn-ghost" type="button" onClick={refreshHardwareStatus} title="Refresh COM ports">
              <RefreshCw size={16} />
            </button>
          </div>

          <label className="field">
            <span>Baud Rate</span>
            <input value={baudRate} onChange={(e) => setBaudRate(e.target.value)} disabled={serialConnected} />
          </label>

          {hardware.serial?.error && <div className="error">{hardware.serial.error}</div>}
          {hardware.serial?.lastLine && (
            <div className="serial-log">
              <small className="muted">Last ESP32 line:</small>
              <code>{hardware.serial.lastLine}</code>
            </div>
          )}

          {serialConnected ? (
            <button className="btn btn-ghost btn-block" onClick={disconnectSerialPort}>
              <Unplug size={16} /> Disconnect {hardware.serial.port}
            </button>
          ) : (
            <button className="btn btn-primary btn-block" disabled={!selectedPort || busy} onClick={handleBackendConnect}>
              <Plug size={16} /> {busy ? 'Connecting...' : 'Connect COM Port'}
            </button>
          )}
        </div>

        <div className="card hw-card">
          <div className="zone-head">
            <div>
              <h3>Browser Direct USB (Web Serial)</h3>
              <small className="muted">Alternative: connect straight from Chrome / Edge</small>
            </div>
            <span className={'pill ' + (webSerial.connected ? 'pill-avail' : 'pill-done')}>
              {webSerial.connected ? 'USB Live' : webSerial.supported ? 'Ready' : 'Unsupported'}
            </span>
          </div>

          <p className="muted">
            Reads <code>WAITER: 0 | BILL: 1 | MANAGER: 1 | FOOD: 1</code> or <code>EVENT:T1:waiter</code> straight from USB and forwards presses to the backend database.
          </p>

          {webSerial.lastLine && (
            <div className="serial-log">
              <small className="muted">Last browser USB line:</small>
              <code>{webSerial.lastLine}</code>
            </div>
          )}

          {webSerial.connected ? (
            <button className="btn btn-ghost btn-block" onClick={disconnectWebSerial}>
              <Unplug size={16} /> Disconnect Browser USB
            </button>
          ) : (
            <button className="btn btn-gold btn-block" disabled={!webSerial.supported} onClick={connectWebSerial}>
              <Usb size={16} /> Connect ESP32 via Browser USB
            </button>
          )}
        </div>
      </div>

      <div className="card hw-pad">
        <div className="zone-head">
          <div>
            <h3>Test ESP32 Button Press ({selectedTable})</h3>
            <small className="muted">Simulates clicking a physical button on your ESP32 pinout and persists to SQLite</small>
          </div>
          <span className="pill pill-avail"><Radio size={13} /> Live DB + SSE</span>
        </div>
        <div className="hw-buttons">
          {ESP_BUTTONS.map((b) => {
            const BtnIcon = b.icon;
            return (
              <button
                key={b.key}
                type="button"
                className="btn btn-ghost hw-btn"
                onClick={() => simulateHardwarePress(selectedTable, b.key)}
              >
                <BtnIcon size={18} />
                <span>{b.label}</span>
                <small className="muted">{b.pin}</small>
                <Play size={14} className="muted" />
              </button>
            );
          })}
        </div>
      </div>

      <div className="card hw-pad">
        <div className="zone-head">
          <div>
            <h3>Wi-Fi HTTP Endpoint (ESP32 Wireless Mode)</h3>
            <small className="muted">Use <code>esp32/cafe_buttons_wifi/cafe_buttons_wifi.ino</code> for wireless tables</small>
          </div>
          <Wifi size={18} className="muted" />
        </div>
        <pre className="code-box">{`POST http://${window.location.hostname}:3001/api/request\nContent-Type: application/json\n\n{"table":"${selectedTable}","category":"waiter"}`}</pre>
      </div>
    </>
  );
}
