import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.join(__dirname, 'cafe.db');

export const STATUS = {
  NEW: 'NEW',
  PROGRESS: 'IN PROGRESS',
  DONE: 'COMPLETED',
};

export const CATEGORIES = {
  waiter: { label: 'Waiter Required', icon: 'Bell' },
  water: { label: 'Water Required', icon: 'Droplets' },
  cutlery: { label: 'Cutlery Required', icon: 'Utensils' },
  bill: { label: 'Bill Requested', icon: 'Receipt' },
  manager: { label: 'Manager Required', icon: 'UserCog' },
  food: { label: 'Food Assistance', icon: 'ChefHat' },
};

const CATEGORY_LIST = Object.keys(CATEGORIES);
const CATEGORY_SET = new Set(CATEGORY_LIST);
const CATEGORY_ALIASES = {
  call: 'waiter',
  bell: 'waiter',
  service: 'waiter',
  utensils: 'cutlery',
  spoon: 'cutlery',
  billing: 'bill',
  check: 'bill',
  help: 'food',
  order: 'food',
};

const SEED_WAITERS = [
  { id: 'w1', username: 'waiter1', password: 'cafe123', name: 'Aarav Sharma' },
  { id: 'w2', username: 'waiter2', password: 'cafe123', name: 'Meera Joshi' },
  { id: 'w3', username: 'waiter3', password: 'cafe123', name: 'Rohan Patil' },
];

const SEED_ZONES = [
  { id: 'z1', name: 'Zone 1', label: 'Window side', ownerId: null, tables: ['T1', 'T2', 'T3', 'T4', 'T5'] },
  { id: 'z2', name: 'Zone 2', label: 'Garden patio', ownerId: 'w2', tables: ['T6', 'T7', 'T8', 'T9', 'T10'] },
  { id: 'z3', name: 'Zone 3', label: 'Upper deck', ownerId: null, tables: ['T11', 'T12', 'T13', 'T14', 'T15'] },
];

const TABLE_SET = new Set(SEED_ZONES.flatMap((z) => z.tables));

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash).split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(key, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function normalizeTable(value) {
  if (value == null) return null;
  const raw = String(value).trim().toUpperCase();
  const id = /^\d+$/.test(raw) ? `T${Number(raw)}` : raw;
  return TABLE_SET.has(id) ? id : null;
}

export function normalizeCategory(value) {
  if (value == null) return null;
  const raw = String(value).trim().toLowerCase();
  if (CATEGORY_SET.has(raw)) return raw;
  if (CATEGORY_ALIASES[raw]) return CATEGORY_ALIASES[raw];
  if (/^[1-6]$/.test(raw)) return CATEGORY_LIST[Number(raw) - 1];
  return null;
}

export function createDatabase(dbPath = process.env.CAFE_DB_PATH || DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS waiters (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'waiter',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS zones (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      label TEXT NOT NULL,
      owner_id TEXT REFERENCES waiters(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cafe_tables (
      id TEXT PRIMARY KEY,
      zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
      seats INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY,
      table_id TEXT NOT NULL REFERENCES cafe_tables(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      status TEXT NOT NULL,
      ack INTEGER NOT NULL DEFAULT 0,
      assigned_waiter_id TEXT REFERENCES waiters(id) ON DELETE SET NULL,
      handled_by TEXT,
      handled_by_id TEXT REFERENCES waiters(id) ON DELETE SET NULL,
      source TEXT NOT NULL DEFAULT 'hardware',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS request_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      actor_name TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
      waiter_id TEXT REFERENCES waiters(id) ON DELETE CASCADE,
      table_id TEXT NOT NULL,
      category TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      waiter_id TEXT NOT NULL REFERENCES waiters(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hardware_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_requests_table_cat_status ON requests(table_id, category, status);
    CREATE INDEX IF NOT EXISTS idx_requests_created_at ON requests(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_waiter ON notifications(waiter_id, created_at DESC);
  `);

  seedInitialData(db);
  return new CafeStore(db);
}

function seedInitialData(db) {
  const now = new Date().toISOString();
  const waiterCount = db.prepare('SELECT COUNT(*) AS cnt FROM waiters').get().cnt;
  if (waiterCount === 0) {
    const insertWaiter = db.prepare(
      'INSERT INTO waiters (id, username, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const w of SEED_WAITERS) {
      insertWaiter.run(w.id, w.username, hashPassword(w.password), w.name, 'waiter', now);
    }
  }

  const zoneCount = db.prepare('SELECT COUNT(*) AS cnt FROM zones').get().cnt;
  if (zoneCount === 0) {
    const insertZone = db.prepare(
      'INSERT INTO zones (id, name, label, owner_id, updated_at) VALUES (?, ?, ?, ?, ?)'
    );
    const insertTable = db.prepare(
      'INSERT INTO cafe_tables (id, zone_id, seats) VALUES (?, ?, ?)'
    );
    for (const z of SEED_ZONES) {
      insertZone.run(z.id, z.name, z.label, z.ownerId, now);
      for (const tableId of z.tables) {
        const seats = 2 + (parseInt(tableId.slice(1), 10) % 3) * 2;
        insertTable.run(tableId, z.id, seats);
      }
    }
  }

  const insertSetting = db.prepare('INSERT OR IGNORE INTO hardware_settings (key, value) VALUES (?, ?)');
  insertSetting.run('default_table', 'T1');
  insertSetting.run('serial_port', '');
  insertSetting.run('baud_rate', '115200');
}

class CafeStore {
  constructor(db) {
    this.db = db;
  }

  close() {
    this.db.close();
  }

  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  listWaiters() {
    return this.db
      .prepare('SELECT id, username, name, role FROM waiters ORDER BY id ASC')
      .all()
      .map((w) => ({ ...w }));
  }

  authenticate(username, password) {
    const clean = String(username || '').trim().toLowerCase();
    const row = this.db
      .prepare('SELECT id, username, password_hash, name, role FROM waiters WHERE username = ?')
      .get(clean);
    if (!row || !verifyPassword(String(password || ''), row.password_hash)) {
      return null;
    }
    return { id: row.id, username: row.username, name: row.name, role: row.role };
  }

  createSession(waiterId) {
    const token = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    this.db
      .prepare('INSERT INTO sessions (token, waiter_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .run(token, waiterId, now.toISOString(), expires.toISOString());
    return token;
  }

  getSessionUser(token) {
    if (!token) return null;
    const row = this.db
      .prepare(
        `SELECT s.token, s.expires_at, w.id, w.username, w.name, w.role
         FROM sessions s
         JOIN waiters w ON w.id = s.waiter_id
         WHERE s.token = ?`
      )
      .get(token);
    if (!row) return null;
    if (Date.parse(row.expires_at) <= Date.now()) {
      this.deleteSession(token);
      return null;
    }
    return { id: row.id, username: row.username, name: row.name, role: row.role };
  }

  deleteSession(token) {
    if (!token) return;
    this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }

  listZones() {
    const zones = this.db
      .prepare(
        `SELECT z.id, z.name, z.label, z.owner_id, w.name AS owner_name, z.updated_at
         FROM zones z
         LEFT JOIN waiters w ON w.id = z.owner_id
         ORDER BY z.id ASC`
      )
      .all();
    const tables = this.db.prepare('SELECT id, zone_id, seats FROM cafe_tables ORDER BY CAST(SUBSTR(id, 2) AS INTEGER)').all();
    return zones.map((z) => ({
      id: z.id,
      name: z.name,
      label: z.label,
      ownerId: z.owner_id || null,
      ownerName: z.owner_name || null,
      updatedAt: z.updated_at,
      tables: tables.filter((t) => t.zone_id === z.id).map((t) => t.id),
    }));
  }

  getZoneOwnersMap() {
    const rows = this.db.prepare('SELECT id, owner_id FROM zones').all();
    return Object.fromEntries(rows.map((r) => [r.id, r.owner_id || null]));
  }

  listTables() {
    return this.db
      .prepare('SELECT id, zone_id AS zoneId, seats FROM cafe_tables ORDER BY CAST(SUBSTR(id, 2) AS INTEGER)')
      .all()
      .map((t) => ({ ...t }));
  }

  claimZone(zoneId, waiterId) {
    return this.transaction(() => {
      const zone = this.db.prepare('SELECT id, name, owner_id FROM zones WHERE id = ?').get(zoneId);
      if (!zone) return { ok: false, status: 404, error: 'Zone not found' };
      if (zone.owner_id && zone.owner_id !== waiterId) {
        return { ok: false, status: 409, error: `${zone.name} is already occupied` };
      }
      const existing = this.db.prepare('SELECT id, name FROM zones WHERE owner_id = ?').get(waiterId);
      if (existing && existing.id !== zoneId) {
        return { ok: false, status: 409, error: 'Release your current zone first' };
      }
      const now = new Date().toISOString();
      this.db.prepare('UPDATE zones SET owner_id = ?, updated_at = ? WHERE id = ?').run(waiterId, now, zoneId);
      return { ok: true, zoneOwners: this.getZoneOwnersMap(), zones: this.listZones() };
    });
  }

  releaseZone(zoneId, waiterId) {
    return this.transaction(() => {
      const zone = this.db.prepare('SELECT id, name, owner_id FROM zones WHERE id = ?').get(zoneId);
      if (!zone) return { ok: false, status: 404, error: 'Zone not found' };
      if (zone.owner_id !== waiterId) {
        return { ok: false, status: 403, error: `You do not own ${zone.name}` };
      }
      const now = new Date().toISOString();
      this.db.prepare('UPDATE zones SET owner_id = NULL, updated_at = ? WHERE id = ?').run(now, zoneId);
      return { ok: true, zoneOwners: this.getZoneOwnersMap(), zones: this.listZones() };
    });
  }

  assignZone(zoneId, waiterId) {
    return this.transaction(() => {
      const zone = this.db.prepare('SELECT id FROM zones WHERE id = ?').get(zoneId);
      if (!zone) return { ok: false, status: 404, error: 'Zone not found' };
      if (waiterId) {
        const waiter = this.db.prepare('SELECT id FROM waiters WHERE id = ?').get(waiterId);
        if (!waiter) return { ok: false, status: 404, error: 'Waiter not found' };
        this.db.prepare('UPDATE zones SET owner_id = NULL WHERE owner_id = ?').run(waiterId);
      }
      const now = new Date().toISOString();
      this.db.prepare('UPDATE zones SET owner_id = ?, updated_at = ? WHERE id = ?').run(waiterId || null, now, zoneId);
      return { ok: true, zoneOwners: this.getZoneOwnersMap(), zones: this.listZones() };
    });
  }

  formatRequestRow(row) {
    if (!row) return null;
    const logs = this.db
      .prepare('SELECT status AS s, actor_name AS by, created_at AS t FROM request_logs WHERE request_id = ? ORDER BY id ASC')
      .all(row.id)
      .map((l) => ({ s: l.s, t: l.t, ...(l.by ? { by: l.by } : {}) }));
    return {
      id: row.id,
      table: row.table_id,
      category: row.category,
      status: row.status,
      ack: Boolean(row.ack),
      assignedWaiterId: row.assigned_waiter_id || null,
      by: row.handled_by || null,
      handledById: row.handled_by_id || null,
      source: row.source,
      time: row.created_at,
      updatedAt: row.updated_at,
      log: logs,
    };
  }

  listRequests(limit = 200) {
    const rows = this.db
      .prepare('SELECT * FROM requests ORDER BY created_at DESC LIMIT ?')
      .all(limit);
    const logsRows = this.db
      .prepare('SELECT request_id, status AS s, actor_name AS by, created_at AS t FROM request_logs ORDER BY id ASC')
      .all();
    const logsByReq = new Map();
    for (const l of logsRows) {
      if (!logsByReq.has(l.request_id)) logsByReq.set(l.request_id, []);
      logsByReq.get(l.request_id).push({ s: l.s, t: l.t, ...(l.by ? { by: l.by } : {}) });
    }
    return rows.map((row) => ({
      id: row.id,
      table: row.table_id,
      category: row.category,
      status: row.status,
      ack: Boolean(row.ack),
      assignedWaiterId: row.assigned_waiter_id || null,
      by: row.handled_by || null,
      handledById: row.handled_by_id || null,
      source: row.source,
      time: row.created_at,
      updatedAt: row.updated_at,
      log: logsByReq.get(row.id) || [{ s: row.status, t: row.created_at }],
    }));
  }

  createHardwareRequest({ table, category, source = 'hardware' }) {
    return this.transaction(() => {
      const existingOpen = this.db
        .prepare(
          `SELECT * FROM requests
           WHERE table_id = ? AND category = ? AND status != ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(table, category, STATUS.DONE);

      if (existingOpen) {
        return {
          ok: true,
          duplicate: true,
          request: this.formatRequestRow(existingOpen),
          notification: null,
        };
      }

      const now = new Date().toISOString();
      const id = `hw-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
      const ownerRow = this.db
        .prepare(
          `SELECT z.owner_id, z.id AS zone_id, z.name AS zone_name
           FROM cafe_tables t
           JOIN zones z ON z.id = t.zone_id
           WHERE t.id = ?`
        )
        .get(table);
      const assignedWaiterId = ownerRow?.owner_id || null;

      this.db
        .prepare(
          `INSERT INTO requests
           (id, table_id, category, status, ack, assigned_waiter_id, handled_by, handled_by_id, source, created_at, updated_at)
           VALUES (?, ?, ?, ?, 0, ?, NULL, NULL, ?, ?, ?)`
        )
        .run(id, table, category, STATUS.NEW, assignedWaiterId, source, now, now);

      this.db
        .prepare('INSERT INTO request_logs (request_id, status, actor_name, created_at) VALUES (?, ?, NULL, ?)')
        .run(id, STATUS.NEW, now);

      const noteId = `nt-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
      const catLabel = CATEGORIES[category]?.label || category;
      const message = `${table}: ${catLabel}`;

      this.db
        .prepare(
          `INSERT INTO notifications
           (id, request_id, waiter_id, table_id, category, message, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
        )
        .run(noteId, id, assignedWaiterId, table, category, message, now);

      const reqRow = this.db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
      const noteRow = this.db.prepare('SELECT * FROM notifications WHERE id = ?').get(noteId);

      return {
        ok: true,
        duplicate: false,
        request: this.formatRequestRow(reqRow),
        notification: {
          id: noteRow.id,
          requestId: noteRow.request_id,
          waiterId: noteRow.waiter_id || null,
          table: noteRow.table_id,
          category: noteRow.category,
          message: noteRow.message,
          read: Boolean(noteRow.is_read),
          time: noteRow.created_at,
        },
      };
    });
  }

  acknowledgeRequest(id, waiter) {
    return this.transaction(() => {
      const reqRow = this.db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
      if (!reqRow) return { ok: false, status: 404, error: 'Request not found' };
      const now = new Date().toISOString();
      this.db
        .prepare('UPDATE requests SET ack = 1, handled_by = ?, handled_by_id = ?, updated_at = ? WHERE id = ?')
        .run(waiter.name, waiter.id, now, id);
      const updated = this.db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
      return { ok: true, request: this.formatRequestRow(updated) };
    });
  }

  startRequest(id, waiter) {
    return this.transaction(() => {
      const reqRow = this.db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
      if (!reqRow) return { ok: false, status: 404, error: 'Request not found' };
      const now = new Date().toISOString();
      this.db
        .prepare('UPDATE requests SET status = ?, ack = 1, handled_by = ?, handled_by_id = ?, updated_at = ? WHERE id = ?')
        .run(STATUS.PROGRESS, waiter.name, waiter.id, now, id);
      if (reqRow.status !== STATUS.PROGRESS) {
        this.db
          .prepare('INSERT INTO request_logs (request_id, status, actor_name, created_at) VALUES (?, ?, ?, ?)')
          .run(id, STATUS.PROGRESS, waiter.name, now);
      }
      const updated = this.db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
      return { ok: true, request: this.formatRequestRow(updated) };
    });
  }

  completeRequest(id, waiter) {
    return this.transaction(() => {
      const reqRow = this.db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
      if (!reqRow) return { ok: false, status: 404, error: 'Request not found' };
      const now = new Date().toISOString();
      const actorName = reqRow.handled_by || waiter.name;
      const actorId = reqRow.handled_by_id || waiter.id;
      this.db
        .prepare('UPDATE requests SET status = ?, ack = 1, handled_by = ?, handled_by_id = ?, updated_at = ? WHERE id = ?')
        .run(STATUS.DONE, actorName, actorId, now, id);
      if (reqRow.status !== STATUS.DONE) {
        this.db
          .prepare('INSERT INTO request_logs (request_id, status, actor_name, created_at) VALUES (?, ?, ?, ?)')
          .run(id, STATUS.DONE, waiter.name, now);
      }
      const updated = this.db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
      return { ok: true, request: this.formatRequestRow(updated) };
    });
  }

  listNotifications(waiterId, limit = 30) {
    const rows = waiterId
      ? this.db
          .prepare(
            `SELECT n.* FROM notifications n
             LEFT JOIN cafe_tables t ON t.id = n.table_id
             LEFT JOIN zones z ON z.id = t.zone_id
             WHERE n.waiter_id = ? OR (n.waiter_id IS NULL AND (z.owner_id IS NULL OR z.owner_id = ?))
             ORDER BY n.created_at DESC LIMIT ?`
          )
          .all(waiterId, waiterId, limit)
      : this.db
          .prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT ?')
          .all(limit);

    return rows.map((n) => ({
      id: n.id,
      requestId: n.request_id,
      waiterId: n.waiter_id || null,
      table: n.table_id,
      category: n.category,
      message: n.message,
      read: Boolean(n.is_read),
      time: n.created_at,
    }));
  }

  markNotificationsRead(waiterId) {
    if (waiterId) {
      this.db
        .prepare(
          `UPDATE notifications SET is_read = 1
           WHERE waiter_id = ? OR waiter_id IS NULL`
        )
        .run(waiterId);
    } else {
      this.db.prepare('UPDATE notifications SET is_read = 1').run();
    }
  }

  clearNotifications(waiterId) {
    if (waiterId) {
      this.db
        .prepare('DELETE FROM notifications WHERE waiter_id = ? OR waiter_id IS NULL')
        .run(waiterId);
    } else {
      this.db.prepare('DELETE FROM notifications').run();
    }
  }

  clearRequests() {
    this.transaction(() => {
      this.db.prepare('DELETE FROM notifications').run();
      this.db.prepare('DELETE FROM request_logs').run();
      this.db.prepare('DELETE FROM requests').run();
    });
  }

  resetDemo() {
    this.transaction(() => {
      this.db.prepare('DELETE FROM notifications').run();
      this.db.prepare('DELETE FROM request_logs').run();
      this.db.prepare('DELETE FROM requests').run();
      const now = new Date().toISOString();
      for (const z of SEED_ZONES) {
        this.db.prepare('UPDATE zones SET owner_id = ?, updated_at = ? WHERE id = ?').run(z.ownerId, now, z.id);
      }
    });
  }

  getHardwareSettings() {
    const rows = this.db.prepare('SELECT key, value FROM hardware_settings').all();
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return {
      defaultTable: map.default_table || 'T1',
      serialPort: map.serial_port || '',
      baudRate: Number(map.baud_rate || 115200),
    };
  }

  updateHardwareSettings({ defaultTable, serialPort, baudRate }) {
    const upsert = this.db.prepare(
      'INSERT INTO hardware_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );
    if (defaultTable !== undefined) {
      const normalized = normalizeTable(defaultTable);
      if (!normalized) return { ok: false, error: 'defaultTable must be T1–T15' };
      upsert.run('default_table', normalized);
    }
    if (serialPort !== undefined) {
      upsert.run('serial_port', String(serialPort).trim());
    }
    if (baudRate !== undefined) {
      const rate = Number(baudRate);
      if (!Number.isFinite(rate) || rate <= 0) return { ok: false, error: 'Invalid baud rate' };
      upsert.run('baud_rate', String(rate));
    }
    return { ok: true, settings: this.getHardwareSettings() };
  }
}
