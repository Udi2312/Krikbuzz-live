import { query } from '../config/db.js';
import { BUCKETS, getBucketForRuns, isOverLocked, scorePrediction } from './cricket.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function submitPrediction({ matchId, userId, innings, over, bucket }) {
  if (!BUCKETS.includes(bucket)) {
    throw new HttpError(400, 'Bucket must be one of "0-5", "6-10", "11+"');
  }

  const parsedInnings = Number(innings);
  const parsedOver = Number(over);
  if (!Number.isInteger(parsedInnings) || (parsedInnings !== 1 && parsedInnings !== 2)) {
    throw new HttpError(400, 'Invalid innings');
  }
  if (!Number.isInteger(parsedOver) || parsedOver < 1) {
    throw new HttpError(400, 'Invalid over number');
  }

  const matchRes = await query(
    `SELECT id, status, current_innings, max_overs FROM matches WHERE id = $1`,
    [matchId]
  );
  const match = matchRes.rows[0];
  if (!match) {
    throw new HttpError(404, 'Match not found');
  }

  if (match.status === 'completed') {
    throw new HttpError(409, 'Predictions are locked for this over');
  }

  const overRes = await query(
    `SELECT COALESCE(MAX(over_num), 0)::int AS current_started_over
     FROM balls
     WHERE match_id = $1 AND innings = $2`,
    [matchId, match.current_innings]
  );
  const currentStartedOver = Number(overRes.rows[0]?.current_started_over || 0);

  if (
    isOverLocked({
      targetInnings: parsedInnings,
      targetOver: parsedOver,
      currentInnings: Number(match.current_innings),
      currentStartedOver,
    })
  ) {
    throw new HttpError(409, 'Predictions are locked for this over');
  }

  try {
    const insertRes = await query(
      `INSERT INTO predictions (match_id, user_id, innings, over_num, bucket)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, match_id, innings, over_num, bucket, points_awarded`,
      [matchId, userId, parsedInnings, parsedOver, bucket]
    );

    const row = insertRes.rows[0];
    return {
      id: row.id,
      matchId: row.match_id,
      innings: Number(row.innings),
      over: Number(row.over_num),
      bucket: row.bucket,
      pointsAwarded: row.points_awarded === null ? null : Number(row.points_awarded),
    };
  } catch (err) {
    if (err.code === '23505') {
      throw new HttpError(409, 'You have already submitted a prediction for this over');
    }
    throw err;
  }
}

export async function scoreOverPredictions(matchId, innings, overNum, overRuns) {
  const predsRes = await query(
    `SELECT id, bucket
     FROM predictions
     WHERE match_id = $1 AND innings = $2 AND over_num = $3 AND points_awarded IS NULL`,
    [matchId, innings, overNum]
  );

  for (const pred of predsRes.rows) {
    const { points } = scorePrediction(pred.bucket, overRuns);
    await query(`UPDATE predictions SET points_awarded = $1 WHERE id = $2`, [points, pred.id]);
  }

  return {
    overScored: overNum,
    overRuns,
    winningBucket: getBucketForRuns(overRuns),
  };
}

export async function getLeaderboard(matchId) {
  const res = await query(
    `SELECT
       u.id AS "userId",
       u.name,
       COALESCE(SUM(p.points_awarded), 0)::int AS points,
       COALESCE(SUM(CASE WHEN p.points_awarded = 10 THEN 1 ELSE 0 END), 0)::int AS "correctCount",
       COUNT(p.id)::int AS "totalPredictions"
     FROM predictions p
     JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1
     GROUP BY u.id, u.name
     ORDER BY points DESC, "correctCount" DESC, u.name ASC`,
    [matchId]
  );

  return res.rows.map((row, idx) => ({
    rank: idx + 1,
    userId: row.userId,
    name: row.name,
    points: Number(row.points),
    correctCount: Number(row.correctCount),
    totalPredictions: Number(row.totalPredictions),
  }));
}

export async function getUserPredictions(matchId, userId) {
  const res = await query(
    `SELECT id, match_id, innings, over_num, bucket, points_awarded, created_at
     FROM predictions
     WHERE match_id = $1 AND user_id = $2
     ORDER BY innings DESC, over_num DESC`,
    [matchId, userId]
  );

  return res.rows.map((row) => ({
    id: row.id,
    matchId: row.match_id,
    innings: Number(row.innings),
    over: Number(row.over_num),
    bucket: row.bucket,
    pointsAwarded: row.points_awarded === null ? null : Number(row.points_awarded),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
  }));
}
