import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase, normalizeCategory, normalizeTable } from './db.js';
import { SerialManager } from './serialManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 100_000) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function parsePayload(req, url) {
  let payload = Object.fromEntries(url.searchParams.entries());
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    const text = (await readBody(req)).trim();
    if (text) {
      const extra = text.startsWith('{')
        ? JSON.parse(text)
        : Object.fromEntries(new URLSearchParams(text).entries());
      payload = { ...payload, ...extra };
    }
  }
  return payload;
}

function getBearerToken(req, url) {
  const auth = req.headers.authorization || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return url.searchParams.get('token') || null;
}

export function createAppServer({ dbPath } = {}) {
  const store = createDatabase(dbPath);
  const sseClients = new Set();
  let isShuttingDown = false;

  const broadcast = (event, data) => {
    if (isShuttingDown) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(payload);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  const settings = store.getHardwareSettings();

  const ingestHardwarePress = ({ table, category, source = 'hardware' }) => {
    const currentSettings = store.getHardwareSettings();
    const resolvedTable = normalizeTable(table ?? currentSettings.defaultTable);
    const resolvedCategory = normalizeCategory(category);
    if (!resolvedTable || !resolvedCategory) {
      return {
        ok: false,
        status: 400,
        error: 'Send valid table (T1–T15) and category (waiter, water, cutlery, bill, manager, food)',
      };
    }

    const result = store.createHardwareRequest({
      table: resolvedTable,
      category: resolvedCategory,
      source,
    });

    if (!result.duplicate) {
      broadcast('request:created', {
        request: result.request,
        notification: result.notification,
      });
    }
    return {
      ok: true,
      status: result.duplicate ? 200 : 201,
      duplicate: result.duplicate,
      event: result.request,
      request: result.request,
      notification: result.notification,
    };
  };

  const serialManager = new SerialManager({
    defaultTable: settings.defaultTable,
    onPress: (ev) => {
      ingestHardwarePress({
        table: ev.table,
        category: ev.category,
        source: 'serial',
      });
      serialManager.emitStatus();
    },
    onStatus: (status) => {
      if (isShuttingDown) return;
      broadcast('hardware:status', {
        settings: store.getHardwareSettings(),
        serial: status,
      });
    },
  });

  const requireAuth = (req, res, url) => {
    const token = getBearerToken(req, url);
    const user = store.getSessionUser(token);
    if (!user) {
      sendJson(res, 401, { ok: false, error: 'Authentication required' });
      return null;
    }
    return { user, token };
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.originalUrl || req.url || '/', 'http://127.0.0.1');
    const pathname = url.pathname;
    const method = req.method || 'GET';

    if (method === 'OPTIONS') {
      sendJson(res, 204, {});
      return;
    }

    try {
      // Health check
      if (pathname === '/api/health' && method === 'GET') {
        const serial = await serialManager.getStatus();
        sendJson(res, 200, { ok: true, db: true, serial });
        return;
      }

      // Real-time SSE stream
      if (pathname === '/api/events' && method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'Access-Control-Allow-Origin': '*',
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ time: new Date().toISOString() })}\n\n`);
        sseClients.add(res);
        const heartbeat = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            clearInterval(heartbeat);
            sseClients.delete(res);
          }
        }, 20000);
        req.on('close', () => {
          clearInterval(heartbeat);
          sseClients.delete(res);
        });
        return;
      }

      // Auth routes
      if (pathname === '/api/auth/login' && method === 'POST') {
        const body = await parsePayload(req, url);
        const user = store.authenticate(body.username, body.password);
        if (!user) {
          sendJson(res, 401, { ok: false, error: 'Username or password is incorrect.' });
          return;
        }
        const token = store.createSession(user.id);
        sendJson(res, 200, { ok: true, token, user });
        return;
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        const token = getBearerToken(req, url);
        const user = store.getSessionUser(token);
        const body = await parsePayload(req, url).catch(() => ({}));
        if (user && body.releaseZone) {
          const zoneOwners = store.getZoneOwnersMap();
          const myZoneId = Object.keys(zoneOwners).find((z) => zoneOwners[z] === user.id);
          if (myZoneId) {
            const rel = store.releaseZone(myZoneId, user.id);
            if (rel.ok) {
              broadcast('zones:updated', { zones: rel.zones, zoneOwners: rel.zoneOwners });
            }
          }
        }
        store.deleteSession(token);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/api/auth/me' && method === 'GET') {
        const auth = requireAuth(req, res, url);
        if (!auth) return;
        sendJson(res, 200, { ok: true, user: auth.user });
        return;
      }

      // Full dashboard state snapshot
      if (pathname === '/api/state' && method === 'GET') {
        const token = getBearerToken(req, url);
        const user = store.getSessionUser(token);
        if (!user) {
          sendJson(res, 401, { ok: false, error: 'Authentication required' });
          return;
        }
        const serial = await serialManager.getStatus();
        sendJson(res, 200, {
          ok: true,
          user,
          waiters: store.listWaiters(),
          zones: store.listZones(),
          zoneOwners: store.getZoneOwnersMap(),
          tables: store.listTables(),
          requests: store.listRequests(),
          notifications: store.listNotifications(user.id),
          hardware: {
            settings: store.getHardwareSettings(),
            serial,
          },
        });
        return;
      }

      // Hardware ingestion endpoint (ESP32 Wi-Fi HTTP or Curl or Web Serial)
      if (pathname === '/api/request' && (method === 'GET' || method === 'POST')) {
        let payload;
        try {
          payload = await parsePayload(req, url);
        } catch {
          sendJson(res, 400, { ok: false, error: 'Request body must be JSON or form data' });
          return;
        }

        const result = ingestHardwarePress({
          table: payload.table ?? payload.tableId ?? payload.id,
          category: payload.category ?? payload.type ?? payload.button,
          source: payload.source || 'hardware',
        });

        sendJson(res, result.status, result);
        return;
      }

      if (pathname === '/api/requests' && method === 'GET') {
        const requests = store.listRequests();
        sendJson(res, 200, { ok: true, events: requests, requests });
        return;
      }

      if (pathname === '/api/requests' && method === 'DELETE') {
        store.clearRequests();
        broadcast('state:reset', {
          zones: store.listZones(),
          zoneOwners: store.getZoneOwnersMap(),
          requests: [],
        });
        sendJson(res, 200, { ok: true });
        return;
      }

      // Request actions (ack, start, complete)
      const reqActionMatch = pathname.match(/^\/api\/requests\/([^/]+)\/(ack|start|complete)$/);
      if (reqActionMatch && method === 'POST') {
        const auth = requireAuth(req, res, url);
        if (!auth) return;
        const reqId = decodeURIComponent(reqActionMatch[1]);
        const action = reqActionMatch[2];
        const result =
          action === 'ack'
            ? store.acknowledgeRequest(reqId, auth.user)
            : action === 'start'
              ? store.startRequest(reqId, auth.user)
              : store.completeRequest(reqId, auth.user);
        if (!result.ok) {
          sendJson(res, result.status || 400, result);
          return;
        }
        broadcast('request:updated', { request: result.request });
        sendJson(res, 200, result);
        return;
      }

      // Zone management
      const zoneActionMatch = pathname.match(/^\/api\/zones\/([^/]+)\/(claim|release|assign)$/);
      if (zoneActionMatch && method === 'POST') {
        const auth = requireAuth(req, res, url);
        if (!auth) return;
        const zoneId = decodeURIComponent(zoneActionMatch[1]);
        const action = zoneActionMatch[2];
        let result;
        if (action === 'claim') {
          result = store.claimZone(zoneId, auth.user.id);
        } else if (action === 'release') {
          result = store.releaseZone(zoneId, auth.user.id);
        } else {
          const body = await parsePayload(req, url).catch(() => ({}));
          result = store.assignZone(zoneId, body.waiterId || null);
        }
        if (!result.ok) {
          sendJson(res, result.status || 400, result);
          return;
        }
        broadcast('zones:updated', { zones: result.zones, zoneOwners: result.zoneOwners });
        sendJson(res, 200, result);
        return;
      }

      // Notifications
      if (pathname === '/api/notifications' && method === 'GET') {
        const auth = requireAuth(req, res, url);
        if (!auth) return;
        sendJson(res, 200, { ok: true, notifications: store.listNotifications(auth.user.id) });
        return;
      }

      if (pathname === '/api/notifications/read' && method === 'POST') {
        const auth = requireAuth(req, res, url);
        if (!auth) return;
        store.markNotificationsRead(auth.user.id);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/api/notifications' && method === 'DELETE') {
        const auth = requireAuth(req, res, url);
        if (!auth) return;
        store.clearNotifications(auth.user.id);
        sendJson(res, 200, { ok: true });
        return;
      }

      // Hardware config & serial bridge
      if (pathname === '/api/hardware/status' && method === 'GET') {
        const serial = await serialManager.getStatus();
        sendJson(res, 200, {
          ok: true,
          settings: store.getHardwareSettings(),
          serial,
        });
        return;
      }

      if (pathname === '/api/hardware/config' && method === 'POST') {
        const auth = requireAuth(req, res, url);
        if (!auth) return;
        const body = await parsePayload(req, url);
        const updated = store.updateHardwareSettings({
          defaultTable: body.defaultTable,
          serialPort: body.serialPort,
          baudRate: body.baudRate,
        });
        if (!updated.ok) {
          sendJson(res, 400, updated);
          return;
        }
        serialManager.setDefaultTable(updated.settings.defaultTable);
        const serial = await serialManager.getStatus();
        broadcast('hardware:status', { settings: updated.settings, serial });
        sendJson(res, 200, { ok: true, settings: updated.settings, serial });
        return;
      }

      if (pathname === '/api/hardware/serial/connect' && method === 'POST') {
        const auth = requireAuth(req, res, url);
        if (!auth) return;
        const body = await parsePayload(req, url);
        const current = store.getHardwareSettings();
        const port = body.port || current.serialPort;
        const baudRate = body.baudRate || current.baudRate;
        const conn = await serialManager.connect(port, baudRate);
        if (!conn.ok) {
          sendJson(res, 400, conn);
          return;
        }
        store.updateHardwareSettings({ serialPort: conn.port, baudRate: conn.baudRate });
        const serial = await serialManager.getStatus();
        sendJson(res, 200, { ok: true, settings: store.getHardwareSettings(), serial });
        return;
      }

      if (pathname === '/api/hardware/serial/disconnect' && method === 'POST') {
        const auth = requireAuth(req, res, url);
        if (!auth) return;
        await serialManager.disconnect();
        const serial = await serialManager.getStatus();
        sendJson(res, 200, { ok: true, settings: store.getHardwareSettings(), serial });
        return;
      }

      if (pathname === '/api/hardware/simulate' && method === 'POST') {
        const auth = requireAuth(req, res, url);
        if (!auth) return;
        const body = await parsePayload(req, url);
        const result = ingestHardwarePress({
          table: body.table,
          category: body.category || body.button,
          source: 'simulator',
        });
        sendJson(res, result.status, result);
        return;
      }

      if (pathname === '/api/reset' && method === 'POST') {
        const auth = requireAuth(req, res, url);
        if (!auth) return;
        store.resetDemo();
        const payload = {
          zones: store.listZones(),
          zoneOwners: store.getZoneOwnersMap(),
          requests: [],
        };
        broadcast('state:reset', payload);
        sendJson(res, 200, { ok: true, ...payload });
        return;
      }

      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { ok: false, error: 'API route not found' });
        return;
      }

      // Static files in production (dist/)
      if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
        const reqPath = pathname === '/' ? '/index.html' : pathname;
        const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
        let filePath = path.join(DIST_DIR, safePath);
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(DIST_DIR, 'index.html');
        }
        const ext = path.extname(filePath);
        res.statusCode = 200;
        res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
        fs.createReadStream(filePath).pipe(res);
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Not found (run Vite dev server or npm run build)' });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err?.message || 'Internal server error' });
    }
  });

  const startSerialIfConfigured = async () => {
    const autoPort = process.env.ESP32_PORT || settings.serialPort;
    if (autoPort) {
      await serialManager.connect(autoPort, settings.baudRate).catch(() => {});
    }
  };

  const shutdown = async () => {
    isShuttingDown = true;
    await serialManager.disconnect({ silent: true });
    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(() => resolve()));
    store.close();
  };

  return { server, store, serialManager, startSerialIfConfigured, shutdown };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const PORT = Number(process.env.PORT || 3001);
  const HOST = process.env.HOST || '0.0.0.0';
  const app = createAppServer();
  app.server.listen(PORT, HOST, () => {
    console.log(`Cafe Waiter backend listening on http://${HOST}:${PORT}`);
    console.log(`SQLite database ready at server/cafe.db`);
    app.startSerialIfConfigured();
  });

  const handleSignal = async () => {
    await app.shutdown();
    process.exit(0);
  };
  process.on('SIGINT', handleSignal);
  process.on('SIGTERM', handleSignal);
}
