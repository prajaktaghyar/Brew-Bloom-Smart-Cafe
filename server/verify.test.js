import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSerialLineParser } from '../shared/serialParser.js';
import { createAppServer } from './index.js';

test('serialParser detects falling-edge ESP32 button presses without duplicate spam', () => {
  const parser = createSerialLineParser({ defaultTable: 'T1' });

  // Idle state (INPUT_PULLUP = 1)
  assert.deepEqual(parser.parseLine('WAITER: 1 | BILL: 1 | MANAGER: 1 | FOOD: 1'), []);

  // User clicks WAITER (GPIO 18 goes LOW -> 0)
  const first = parser.parseLine('WAITER: 0 | BILL: 1 | MANAGER: 1 | FOOD: 1');
  assert.equal(first.length, 1);
  assert.equal(first[0].table, 'T1');
  assert.equal(first[0].category, 'waiter');

  // User still holding WAITER on next 500ms loop -> no duplicate event
  assert.deepEqual(parser.parseLine('WAITER: 0 | BILL: 1 | MANAGER: 1 | FOOD: 1'), []);

  // User releases WAITER, presses BILL
  assert.deepEqual(parser.parseLine('WAITER: 1 | BILL: 1 | MANAGER: 1 | FOOD: 1'), []);
  const bill = parser.parseLine('WAITER: 1 | BILL: 0 | MANAGER: 1 | FOOD: 1');
  assert.equal(bill.length, 1);
  assert.equal(bill[0].category, 'bill');

  // Debounced EVENT line
  const ev = parser.parseLine('EVENT:T4:manager');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].table, 'T4');
  assert.equal(ev[0].category, 'manager');
});

test('backend SQLite API, zone routing, notifications, and SSE flow', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cafe-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const app = createAppServer({ dbPath });

  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.db, true);

    // 2. Auth checks
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'waiter1', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const w1Login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'waiter1', password: 'cafe123' }),
    }).then((r) => r.json());
    assert.equal(w1Login.ok, true);
    assert.ok(w1Login.token);

    const w2Login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'waiter2', password: 'cafe123' }),
    }).then((r) => r.json());
    assert.equal(w2Login.ok, true);

    // 3. waiter1 claims Zone 1 (T1-T5)
    const claimRes = await fetch(`${baseUrl}/api/zones/z1/claim`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${w1Login.token}` },
    });
    assert.equal(claimRes.status, 200);

    // waiter2 cannot claim Zone 1 while occupied
    const conflictRes = await fetch(`${baseUrl}/api/zones/z1/claim`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${w2Login.token}` },
    });
    assert.equal(conflictRes.status, 409);

    // 4. Open SSE stream and verify real-time push on WAITER button press
    const sseController = new AbortController();
    const sseRes = await fetch(`${baseUrl}/api/events`, { signal: sseController.signal });
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let sseChunk = '';

    // Press WAITER on T1
    const pressRes = await fetch(`${baseUrl}/api/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table: 'T1', category: 'waiter' }),
    });
    assert.equal(pressRes.status, 201);
    const pressData = await pressRes.json();
    assert.equal(pressData.request.table, 'T1');
    assert.equal(pressData.request.category, 'waiter');
    assert.equal(pressData.request.assignedWaiterId, 'w1');
    assert.equal(pressData.notification.waiterId, 'w1');

    // Read SSE until we see request:created
    for (let i = 0; i < 6; i++) {
      const { value } = await reader.read();
      sseChunk += decoder.decode(value, { stream: true });
      if (sseChunk.includes('event: request:created')) break;
    }
    assert.ok(sseChunk.includes('event: request:created'));
    sseController.abort();

    // 5. Verify notification went to waiter1 and NOT waiter2
    const w1Notes = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${w1Login.token}` },
    }).then((r) => r.json());
    assert.equal(w1Notes.notifications.length, 1);
    assert.equal(w1Notes.notifications[0].table, 'T1');
    assert.equal(w1Notes.notifications[0].read, false);

    const w2Notes = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${w2Login.token}` },
    }).then((r) => r.json());
    assert.equal(w2Notes.notifications.length, 0);

    // 6. Request lifecycle: ack -> start -> complete
    const reqId = pressData.request.id;
    const ackRes = await fetch(`${baseUrl}/api/requests/${reqId}/ack`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${w1Login.token}` },
    }).then((r) => r.json());
    assert.equal(ackRes.request.ack, true);
    assert.equal(ackRes.request.by, 'Aarav Sharma');

    const startRes = await fetch(`${baseUrl}/api/requests/${reqId}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${w1Login.token}` },
    }).then((r) => r.json());
    assert.equal(startRes.request.status, 'IN PROGRESS');

    const doneRes = await fetch(`${baseUrl}/api/requests/${reqId}/complete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${w1Login.token}` },
    }).then((r) => r.json());
    assert.equal(doneRes.request.status, 'COMPLETED');
    assert.equal(doneRes.request.log.length, 3);

    // 7. After completion, pressing WAITER again creates a new request
    const secondPress = await fetch(`${baseUrl}/api/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table: 'T1', category: 'waiter' }),
    });
    assert.equal(secondPress.status, 201);
  } finally {
    await app.shutdown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
