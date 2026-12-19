import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createSerialLineParser } from '../shared/serialParser.js';

const execFileAsync = promisify(execFile);

export class SerialManager {
  constructor({ defaultTable = 'T1', onPress, onStatus } = {}) {
    this.isWindows = process.platform === 'win32';
    this.proc = null;
    this.port = null;
    this.baudRate = 115200;
    this.connected = false;
    this.lastLine = '';
    this.lastEvent = null;
    this.error = null;
    this.parser = createSerialLineParser({ defaultTable });
    this.onPress = onPress || (() => {});
    this.onStatus = onStatus || (() => {});
    this.lineBuffer = '';
  }

  setDefaultTable(table) {
    this.parser.setDefaultTable(table);
  }

  async listPorts() {
    if (!this.isWindows) return [];
    try {
      const { stdout } = await execFileAsync('powershell', [
        '-NoProfile',
        '-Command',
        '[System.IO.Ports.SerialPort]::GetPortNames() | Sort-Object',
      ]);
      return stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    } catch {
      return [];
    }
  }

  async getStatus() {
    const ports = await this.listPorts();
    return {
      supported: this.isWindows,
      connected: this.connected,
      port: this.port,
      baudRate: this.baudRate,
      lastLine: this.lastLine,
      lastEvent: this.lastEvent,
      error: this.error,
      ports,
    };
  }

  async connect(portName, baudRate = 115200) {
    if (!this.isWindows) {
      return { ok: false, error: 'Backend serial bridge requires Windows or use Web Serial in browser.' };
    }
    const cleanPort = String(portName || '').trim().toUpperCase();
    if (!/^COM\d+$/.test(cleanPort)) {
      return { ok: false, error: 'Provide a valid COM port (e.g., COM3).' };
    }
    const rate = Number(baudRate) || 115200;

    await this.disconnect();

    this.parser.reset();
    this.port = cleanPort;
    this.baudRate = rate;
    this.error = null;
    this.lineBuffer = '';

    const psScript = `
$ErrorActionPreference = 'Stop'
$sp = New-Object System.IO.Ports.SerialPort '${cleanPort}', ${rate}, 'None', 8, 'One'
$sp.ReadTimeout = 500
$sp.NewLine = "\`n"
$sp.DtrEnable = $false
$sp.RtsEnable = $false
try {
  $sp.Open()
  [Console]::Out.WriteLine('__SERIAL_OPEN__')
  [Console]::Out.Flush()
  while ($sp.IsOpen) {
    try {
      $line = $sp.ReadLine()
      if ($null -ne $line) {
        [Console]::Out.WriteLine($line.TrimEnd("\`r"))
        [Console]::Out.Flush()
      }
    } catch [System.TimeoutException] {
      continue
    }
  }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
} finally {
  if ($sp -and $sp.IsOpen) { $sp.Close() }
}
`.trim();

    return new Promise((resolve) => {
      let settled = false;
      const child = spawn('powershell', ['-NoProfile', '-Command', psScript], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.proc = child;

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ ok: true, port: this.port, baudRate: this.baudRate });
        }
      }, 2000);

      child.stdout.on('data', (chunk) => {
        this.lineBuffer += chunk.toString('utf8');
        const lines = this.lineBuffer.split(/\r?\n/);
        this.lineBuffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          if (trimmed === '__SERIAL_OPEN__') {
            this.connected = true;
            this.error = null;
            this.emitStatus();
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              resolve({ ok: true, port: this.port, baudRate: this.baudRate });
            }
            continue;
          }
          this.lastLine = trimmed;
          const events = this.parser.parseLine(trimmed);
          for (const ev of events) {
            this.lastEvent = { ...ev, time: new Date().toISOString() };
            this.onPress(ev);
          }
        }
      });

      child.stderr.on('data', (chunk) => {
        const msg = chunk.toString('utf8').trim();
        if (msg) {
          this.error = msg;
        }
      });

      child.on('exit', (code) => {
        clearTimeout(timeout);
        if (this.proc === child) {
          this.proc = null;
          this.connected = false;
          if (code && !this.error) {
            this.error = `Serial port closed (exit ${code})`;
          }
          this.emitStatus();
        }
        if (!settled) {
          settled = true;
          resolve({ ok: false, error: this.error || 'Failed to open serial port' });
        }
      });
    });
  }

  async disconnect({ silent = false } = {}) {
    if (this.proc) {
      const child = this.proc;
      this.proc = null;
      child.kill();
    }
    this.connected = false;
    if (!silent) {
      await this.emitStatus();
    }
  }

  async emitStatus() {
    const status = await this.getStatus();
    this.onStatus(status);
  }
}
