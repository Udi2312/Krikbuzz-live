import { Router } from 'express';
import { query } from '../config/db.js';
import { buildScorecard } from '../services/cricket.js';
import { formatBallDto } from '../services/wsHub.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { bowlNextBall, maybeAdvanceServerlessDemo, resetMatch } from '../services/simulator.js';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    await maybeAdvanceServerlessDemo();
    const matchesRes = await query(
      `SELECT id, title, team_a, team_b, max_overs, status, current_innings, current_seq
       FROM matches
       ORDER BY id ASC`
    );

    const matches = [];
    for (const m of matchesRes.rows) {
      const innStatsRes = await query(
        `SELECT
           COALESCE(SUM(total_runs), 0)::int AS runs,
           COALESCE(SUM(CASE WHEN is_wicket THEN 1 ELSE 0 END), 0)::int AS wickets,
           COALESCE(SUM(CASE WHEN is_legal THEN 1 ELSE 0 END), 0)::int AS legal_balls,
           COALESCE(MAX(over_num), 0)::int AS current_started_over
         FROM balls
         WHERE match_id = $1 AND innings = $2`,
        [m.id, m.current_innings]
      );
      const stats = innStatsRes.rows[0] || { runs: 0, wickets: 0, legal_balls: 0, current_started_over: 0 };

      let target = null;
      if (Number(m.current_innings) === 2) {
        const inn1Res = await query(
          `SELECT COALESCE(SUM(total_runs), 0)::int AS runs
           FROM balls
           WHERE match_id = $1 AND innings = 1`,
          [m.id]
        );
        target = Number(inn1Res.rows[0]?.runs || 0) + 1;
      }

      const summariesRes = await query(
        `SELECT innings, summary, highlights
         FROM innings_summaries
         WHERE match_id = $1
         ORDER BY innings ASC`,
        [m.id]
      );

      const scorecard = buildScorecard({
        runs: Number(stats.runs),
        wickets: Number(stats.wickets),
        legalBalls: Number(stats.legal_balls),
      });

      matches.push({
        id: m.id,
        title: m.title,
        teamA: m.team_a,
        teamB: m.team_b,
        maxOvers: Number(m.max_overs),
        status: m.status,
        innings: Number(m.current_innings),
        scorecard,
        latestSeq: Number(m.current_seq),
        currentStartedOver: Number(stats.current_started_over),
        target,
        summaries: summariesRes.rows.map((s) => ({
          innings: Number(s.innings),
          summary: s.summary,
          highlights: typeof s.highlights === 'string' ? JSON.parse(s.highlights) : s.highlights,
        })),
      });
    }

    return res.status(200).json({ matches });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/balls', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const sinceRaw = req.query.since;
    const since = sinceRaw !== undefined && sinceRaw !== '' && !Number.isNaN(Number(sinceRaw))
      ? Math.max(0, Math.trunc(Number(sinceRaw)))
      : 0;

    const matchCheck = await query(`SELECT id FROM matches WHERE id = $1`, [matchId]);
    if (matchCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const ballsRes = await query(
      `SELECT * FROM balls
       WHERE match_id = $1 AND seq > $2
       ORDER BY seq ASC`,
      [matchId, since]
    );

    return res.status(200).json({
      balls: ballsRes.rows.map(formatBallDto),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/simulate', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const body = req.body || {};

    if (body.action === 'reset') {
      await resetMatch(matchId);
      return res.status(200).json({ status: 'reset' });
    }

    let customPayload = null;
    if (body.ball && typeof body.ball === 'object') {
      customPayload = body.ball;
    } else if (
      body.action !== 'next_ball' &&
      (body.runsBat !== undefined ||
        body.extrasType !== undefined ||
        body.isWicket !== undefined ||
        body.batter !== undefined ||
        body.bowler !== undefined)
    ) {
      customPayload = body;
    }

    const ball = await bowlNextBall(matchId, customPayload);
    return res.status(200).json({ ball });
  } catch (err) {
    return next(err);
  }
});

export default router;
