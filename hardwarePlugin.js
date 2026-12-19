const TABLES = new Set(Array.from({ length: 15 }, (_, i) => `T${i + 1}`));
const CATEGORIES = ['waiter', 'water', 'cutlery', 'bill', 'manager', 'food'];
const CATEGORY_SET = new Set(CATEGORIES);
const ALIASES = {
  call: 'waiter', bell: 'waiter', service: 'waiter',
  utensils: 'cutlery', spoon: 'cutlery',
  billing: 'bill', check: 'bill',
  help: 'food', order: 'food',
};

function send(res, code, body) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 100_000) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function normalizeTable(value) {
  if (value == null) return null;
  const raw = String(value).trim().toUpperCase();
  const id = /^\d+$/.test(raw) ? `T${Number(raw)}` : raw;
  return TABLES.has(id) ? id : null;
}

function normalizeCategory(value) {
  if (value == null) return null;
  const raw = String(value).trim().toLowerCase();
  if (CATEGORY_SET.has(raw)) return raw;
  if (ALIASES[raw]) return ALIASES[raw];
  if (/^[1-6]$/.test(raw)) return CATEGORIES[Number(raw) - 1];
  return null;
}

export function hardwarePlugin() {
  const events = [];

  return {
    name: 'hardware-requests',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.originalUrl || req.url, 'http://127.0.0.1');
        if (url.pathname === '/api/requests' && req.method === 'GET') {
          send(res, 200, { events });
          return;
        }
        if (url.pathname === '/api/requests' && req.method === 'DELETE') {
          events.length = 0;
          send(res, 200, { ok: true });
          return;
        }
        if (url.pathname !== '/api/request' || (req.method !== 'GET' && req.method !== 'POST')) {
          next();
          return;
        }

        let payload = Object.fromEntries(url.searchParams.entries());
        if (req.method === 'POST') {
          try {
            const text = (await readBody(req)).trim();
            if (text) {
              const extra = text.startsWith('{')
                ? JSON.parse(text)
                : Object.fromEntries(new URLSearchParams(text).entries());
              payload = { ...payload, ...extra };
            }
          } catch {
            send(res, 400, { ok: false, error: 'Request body must be JSON or form data' });
            return;
          }
        }

        const table = normalizeTable(payload.table ?? payload.tableId ?? payload.id);
        const category = normalizeCategory(payload.category ?? payload.type ?? payload.button);
        if (!table || !category) {
          send(res, 400, {
            ok: false,
            error: 'Send table (T1–T15) and category (waiter, water, cutlery, bill, manager, food)',
          });
          return;
        }

        const now = new Date().toISOString();
        const recent = events.find((event) =>
          event.table === table && event.category === category && Date.now() - Date.parse(event.time) < 2000);
        if (recent) {
          send(res, 200, { ok: true, duplicate: true, event: recent });
          return;
        }

        const event = { id: `hw-${Date.now().toString(36)}-${events.length + 1}`, table, category, time: now };
        events.unshift(event);
        if (events.length > 200) events.length = 200;
        send(res, 201, { ok: true, event });
      });
    },
  };
}
