import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { closeDb, initDb, seedDatabase } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { resetMemoryRateLimits } from '../../src/config/redis.js';
import { resetMatch } from '../../src/services/simulator.js';

describe('Krikbuzz Live REST API contract', () => {
  let app;
  let adminToken;
  let fanToken;

  beforeAll(async () => {
    await initDb();
    await seedDatabase();
    app = createApp();

    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: env.adminEmail, password: env.adminPassword });
    expect(adminRes.status).toBe(200);
    adminToken = adminRes.body.token;
    expect(adminRes.body.user.role).toBe('admin');

    const signupRes = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'contractfan@example.com', password: 'secret', name: 'Aarav', role: 'admin' });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.user.role).toBe('fan'); // role escalation ignored
    fanToken = signupRes.body.token;
  });

  beforeEach(async () => {
    resetMemoryRateLimits();
    await resetMatch('demo');
  });

  afterAll(async () => {
    await closeDb();
  });

  it('GET /api/health returns { status: "ok" }', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('auth signup/login handles duplicates and invalid credentials', async () => {
    const dup = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'contractfan@example.com', password: 'secret', name: 'Aarav' });
    expect(dup.status).toBe(409);

    const loginOk = await request(app)
      .post('/api/auth/login')
      .send({ email: 'contractfan@example.com', password: 'secret' });
    expect(loginOk.status).toBe(200);
    expect(loginOk.body.token).toBeTruthy();

    const loginBad = await request(app)
      .post('/api/auth/login')
      .send({ email: 'contractfan@example.com', password: 'wrong' });
    expect(loginBad.status).toBe(401);
  });

  it('POST /api/matches/demo/simulate enforces 401, 403, 200 and GET /balls?since=N replays strictly', async () => {
    const noAuth = await request(app).post('/api/matches/demo/simulate').send({});
    expect(noAuth.status).toBe(401);

    const fanRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({});
    expect(fanRes.status).toBe(403);

    const b1 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsBat: 4 });
    expect(b1.status).toBe(200);
    expect(b1.body.ball.seq).toBe(1);

    const b2 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsBat: 6 });
    expect(b2.status).toBe(200);
    expect(b2.body.ball.seq).toBe(2);

    const b3 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ extrasType: 'wide' });
    expect(b3.status).toBe(200);
    expect(b3.body.ball.isLegal).toBe(false);
    expect(b3.body.ball.scorecard.overs).toBe('0.2');

    const replay = await request(app).get('/api/matches/demo/balls?since=1');
    expect(replay.status).toBe(200);
    expect(replay.body.balls.map((b) => b.seq)).toEqual([2, 3]);

    const matchesRes = await request(app).get('/api/matches');
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.matches[0]).toMatchObject({
      id: 'demo',
      latestSeq: 3,
      scorecard: {
        runs: 11,
        wickets: 0,
        legalBalls: 2,
        overs: '0.2',
      },
    });
  });

  it('POST /api/matches/demo/predictions enforces bucket validation, over locks, duplicates, and scoring', async () => {
    const badBucket = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '99+' });
    expect(badBucket.status).toBe(400);

    // Predict over 1 before any ball bowled
    const okPred = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(okPred.status).toBe(201);

    // Duplicate prediction -> 409
    const dupPred = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(dupPred.status).toBe(409);

    // Bowl 6 legal balls of Over 1 (total 8 runs -> '6-10')
    for (let i = 0; i < 6; i++) {
      await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ runsBat: i < 2 ? 2 : 1 }); // 2+2+1+1+1+1 = 8 runs
    }

    // Over 1 is now locked -> 409 (create another fan to avoid duplicate check)
    const fan2Signup = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'fan2@example.com', password: 'secret', name: 'Priya' });
    const fan2Token = fan2Signup.body.token;

    const lockedRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect([400, 409]).toContain(lockedRes.status);

    // Allow async scoring hook a moment to settle
    await new Promise((r) => setTimeout(r, 100));

    const lbRes = await request(app).get('/api/matches/demo/leaderboard');
    expect(lbRes.status).toBe(200);
    expect(lbRes.body.leaderboard[0]).toMatchObject({
      rank: 1,
      name: 'Aarav',
      points: 10,
      correctCount: 1,
      totalPredictions: 1,
    });
  });

  it('POST /api/matches/demo/chat enforces moderation (422) and rate limit (429)', async () => {
    const toxic = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'You are a fucking idiot' });
    expect(toxic.status).toBe(422);

    // Send 5 valid messages (friendly banter allowed)
    for (let i = 1; i <= 5; i++) {
      const ok = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: `Great shot #${i}!` });
      expect(ok.status).toBe(201);
    }

    // 6th message within 10s -> 429
    const limited = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Message 6 too fast' });
    expect(limited.status).toBe(429);
  });

  it('POST /api/matches/demo/ask answers from DB stats and refuses out-of-scope questions', async () => {
    await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ batter: 'V. Kohli', bowler: 'P. Cummins', runsBat: 4 });

    const grounded = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' });
    expect(grounded.status).toBe(200);
    expect(grounded.body.answer).toContain('V. Kohli');
    expect(grounded.body.answer).toContain('4');

    const generalStatus = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'How is the match going?' });
    expect(generalStatus.status).toBe(200);
    expect(generalStatus.body.answer).toContain('IND');
    expect(generalStatus.body.answer).toContain('4/0');

    const outOfScope = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the weather forecast in Melbourne tomorrow?' });
    expect(outOfScope.status).toBe(200);
    expect(outOfScope.body.answer).toBe('I cannot answer that from the current match data.');

    const badAuth = await request(app)
      .post('/api/matches/demo/ask')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .send({ question: 'Who is the top scorer?' });
    expect(badAuth.status).toBe(401);
  });
});
