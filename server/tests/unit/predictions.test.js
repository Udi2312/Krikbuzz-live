import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { closeDb, initDb, query, seedDatabase } from '../../src/config/db.js';
import { bowlNextBall, resetMatch } from '../../src/services/simulator.js';
import { getLeaderboard, HttpError, scoreOverPredictions, submitPrediction } from '../../src/services/predictions.js';

describe('predictions service', () => {
  let fanUserId;

  beforeAll(async () => {
    await initDb();
    await seedDatabase();
    const res = await query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ('predfan@example.com', 'hash', 'PredFan', 'fan')
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`
    );
    fanUserId = res.rows[0].id;
  });

  beforeEach(async () => {
    await resetMatch('demo');
  });

  afterAll(async () => {
    await closeDb();
  });

  it('allows prediction before over starts and rejects duplicate for same over', async () => {
    const pred = await submitPrediction({
      matchId: 'demo',
      userId: fanUserId,
      innings: 1,
      over: 1,
      bucket: '6-10',
    });
    expect(pred.bucket).toBe('6-10');
    expect(pred.pointsAwarded).toBeNull();

    await expect(
      submitPrediction({
        matchId: 'demo',
        userId: fanUserId,
        innings: 1,
        over: 1,
        bucket: '0-5',
      })
    ).rejects.toMatchObject({ status: 409 });
  });

  it('locks over once its first delivery (even a wide) has been bowled', async () => {
    await bowlNextBall('demo', { runsBat: 0, extrasType: 'wide' });

    await expect(
      submitPrediction({
        matchId: 'demo',
        userId: fanUserId,
        innings: 1,
        over: 1,
        bucket: '0-5',
      })
    ).rejects.toThrow(HttpError);

    const over2Pred = await submitPrediction({
      matchId: 'demo',
      userId: fanUserId,
      innings: 1,
      over: 2,
      bucket: '11+',
    });
    expect(over2Pred.over).toBe(2);
  });

  it('scores predictions and updates leaderboard accurately', async () => {
    await submitPrediction({
      matchId: 'demo',
      userId: fanUserId,
      innings: 1,
      over: 1,
      bucket: '6-10',
    });

    await scoreOverPredictions('demo', 1, 1, 8);
    const lb = await getLeaderboard('demo');
    expect(lb[0]).toMatchObject({
      rank: 1,
      userId: fanUserId,
      name: 'PredFan',
      points: 10,
      correctCount: 1,
      totalPredictions: 1,
    });
  });
});
