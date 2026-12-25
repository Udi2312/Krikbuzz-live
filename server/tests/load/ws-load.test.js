import http from 'http';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { WebSocket } from 'ws';
import { createApp } from '../../src/app.js';
import { closeDb, initDb, seedDatabase } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { wsHub } from '../../src/services/wsHub.js';
import { resetMatch } from '../../src/services/simulator.js';

function connectWsClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const receivedBalls = [];
    const waiters = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        receivedBalls.push(msg);
        for (let i = waiters.length - 1; i >= 0; i--) {
          const w = waiters[i];
          if (w.predicate(msg, receivedBalls)) {
            waiters.splice(i, 1);
            clearTimeout(w.timer);
            w.resolve(msg);
          }
        }
      }
    });

    const waitForBall = (predicate, timeoutMs = 2000) =>
      new Promise((res, rej) => {
        const existing = receivedBalls.find((b) => predicate(b, receivedBalls));
        if (existing) return res(existing);
        const timer = setTimeout(() => {
          rej(new Error(`Timed out waiting for ball. Received seqs: [${receivedBalls.map((b) => b.seq).join(',')}]`));
        }, timeoutMs);
        waiters.push({ predicate, resolve: res, reject: rej, timer });
      });

    ws.once('open', () => resolve({ ws, receivedBalls, waitForBall }));
    ws.once('error', reject);
  });
}

describe('50-client WebSocket realtime fan-out and zero-loss replay', () => {
  let server;
  let port;
  let app;
  let adminToken;

  beforeAll(async () => {
    await initDb();
    await seedDatabase();
    await resetMatch('demo');

    app = createApp();
    server = http.createServer(app);
    await wsHub.attach(server);

    await new Promise((resolve) => {
      server.listen(0, () => {
        port = server.address().port;
        resolve();
      });
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: env.adminEmail, password: env.adminPassword });
    adminToken = loginRes.body.token;
  });

  afterAll(async () => {
    await wsHub.close();
    await new Promise((resolve) => server.close(resolve));
    await closeDb();
  });

  it('fans out a live ball to 50 concurrent clients in < 1000ms and replays missed balls with zero gaps/duplicates', async () => {
    const wsBaseUrl = `ws://127.0.0.1:${port}/ws?matchId=demo`;

    // 1. Connect 50 concurrent clients
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => connectWsClient(wsBaseUrl))
    );

    // 2. Trigger simulated ball #1 and measure fan-out latency across all 50 clients
    const t0 = Date.now();
    const waitAll = Promise.all(
      clients.map((c) => c.waitForBall((b) => b.seq === 1, 1000))
    );

    const sim1 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsBat: 4 });
    expect(sim1.status).toBe(200);
    expect(sim1.body.ball.seq).toBe(1);

    await waitAll;
    const elapsedMs = Date.now() - t0;
    expect(elapsedMs).toBeLessThan(1000);

    // 3. Disconnect 5 clients at lastSeq = 1
    const disconnected = clients.slice(0, 5);
    const staying = clients.slice(5);
    await Promise.all(
      disconnected.map(
        (c) =>
          new Promise((res) => {
            if (c.ws.readyState === WebSocket.CLOSED) return res();
            c.ws.once('close', res);
            c.ws.close();
          })
      )
    );

    // 4. Trigger 3 more balls (seq 2, 3, 4)
    for (const runsBat of [1, 6, 0]) {
      const res = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ runsBat });
      expect(res.status).toBe(200);
    }

    await Promise.all(staying.map((c) => c.waitForBall((b) => b.seq === 4, 1000)));

    // 5. Reconnect the 5 clients with ?since=1 and assert they receive seq 2, 3, 4 before live seq 5
    const reconnected = await Promise.all(
      disconnected.map(() => connectWsClient(`${wsBaseUrl}&since=1`))
    );

    await Promise.all(reconnected.map((c) => c.waitForBall((b) => b.seq === 4, 2000)));

    // Trigger live ball seq 5
    const sim5 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsBat: 2 });
    expect(sim5.body.ball.seq).toBe(5);

    await Promise.all([
      ...staying.map((c) => c.waitForBall((b) => b.seq === 5, 1000)),
      ...reconnected.map((c) => c.waitForBall((b) => b.seq === 5, 1000)),
    ]);

    // Verify strict ascending order [2, 3, 4, 5] with zero gaps and zero duplicates
    for (const c of reconnected) {
      const seqs = c.receivedBalls.map((b) => b.seq);
      expect(seqs).toEqual([2, 3, 4, 5]);
    }

    // Clean up all sockets
    for (const c of [...staying, ...reconnected]) {
      c.ws.close();
    }
  });
});
