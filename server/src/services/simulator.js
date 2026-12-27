import { query, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { buildScorecard, computeDelivery, getNextDeliveryPosition } from './cricket.js';
import { formatBallDto, wsHub } from './wsHub.js';
import { scoreOverPredictions } from './predictions.js';
import { computeMatchFacts } from './stats.js';
import { generateBallCommentary, generateInningsSummary } from './ai.js';

const TEAM_ROSTERS = {
  IND: [
    'R. Sharma',
    'Y. Jaiswal',
    'V. Kohli',
    'S. Yadav',
    'R. Pant',
    'H. Pandya',
    'R. Jadeja',
    'A. Patel',
    'K. Yadav',
    'J. Bumrah',
    'A. Singh',
  ],
  AUS: [
    'T. Head',
    'M. Marsh',
    'S. Smith',
    'G. Maxwell',
    'M. Stoinis',
    'T. David',
    'M. Wade',
    'P. Cummins',
    'M. Starc',
    'A. Zampa',
    'J. Hazlewood',
  ],
};

const WEIGHTED_OUTCOMES = [
  { weight: 28, runsBat: 0, extrasType: null, isWicket: false },
  { weight: 29, runsBat: 1, extrasType: null, isWicket: false },
  { weight: 10, runsBat: 2, extrasType: null, isWicket: false },
  { weight: 2, runsBat: 3, extrasType: null, isWicket: false },
  { weight: 14, runsBat: 4, extrasType: null, isWicket: false },
  { weight: 7, runsBat: 6, extrasType: null, isWicket: false },
  { weight: 3, runsBat: 0, extrasType: 'wide', isWicket: false },
  { weight: 2, runsBat: 1, extrasType: 'noball', isWicket: false },
  { weight: 5, runsBat: 0, extrasType: null, isWicket: true },
];

const DISMISSAL_TYPES = ['caught', 'bowled', 'lbw', 'caught behind', 'run out'];

function pickWeightedOutcome() {
  const totalWeight = WEIGHTED_OUTCOMES.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * totalWeight;
  for (const item of WEIGHTED_OUTCOMES) {
    r -= item.weight;
    if (r <= 0) {
      return {
        runsBat: item.runsBat,
        extrasType: item.extrasType,
        isWicket: item.isWicket,
        dismissalType: item.isWicket
          ? DISMISSAL_TYPES[Math.floor(Math.random() * DISMISSAL_TYPES.length)]
          : null,
      };
    }
  }
  return { runsBat: 1, extrasType: null, isWicket: false, dismissalType: null };
}

/**
 * Reconstruct striker, non-striker, bowler, and totals from existing innings balls.
 */
function deriveInningsState(balls, battingTeam, bowlingTeam) {
  const batRoster = TEAM_ROSTERS[battingTeam] || TEAM_ROSTERS.IND;
  const bowlRoster = TEAM_ROSTERS[bowlingTeam] || TEAM_ROSTERS.AUS;
  const bowlers = bowlRoster.slice(-5).reverse(); // Use top 5 specialist bowlers

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let strikerIdx = 0;
  let nonStrikerIdx = 1;
  let nextBatterIdx = 2;

  for (const b of balls) {
    runs += Number(b.total_runs);
    if (b.is_legal) legalBalls += 1;

    if (b.is_wicket) {
      wickets += 1;
      strikerIdx = Math.min(nextBatterIdx, batRoster.length - 1);
      nextBatterIdx += 1;
    } else if (Number(b.runs_bat) % 2 === 1) {
      const tmp = strikerIdx;
      strikerIdx = nonStrikerIdx;
      nonStrikerIdx = tmp;
    }

    if (b.is_legal && Number(b.ball_in_over) === 6) {
      const tmp = strikerIdx;
      strikerIdx = nonStrikerIdx;
      nonStrikerIdx = tmp;
    }
  }

  const currentOverIdx = Math.floor(legalBalls / 6);
  const bowler = bowlers[currentOverIdx % bowlers.length];
  const striker = batRoster[Math.min(strikerIdx, batRoster.length - 1)];

  return {
    runs,
    wickets,
    legalBalls,
    striker,
    bowler,
  };
}

let simInterval = null;
let resetTimeout = null;
let isTickRunning = false;

export async function resetMatch(matchId = 'demo') {
  await withTransaction(async (client) => {
    await client.query(`DELETE FROM balls WHERE match_id = $1`, [matchId]);
    await client.query(`DELETE FROM innings_summaries WHERE match_id = $1`, [matchId]);
    await client.query(`DELETE FROM predictions WHERE match_id = $1`, [matchId]);
    await client.query(
      `UPDATE matches
       SET status = 'live', current_innings = 1, current_seq = 0, updated_at = NOW()
       WHERE id = $1`,
      [matchId]
    );
  });
  await wsHub.broadcastMatchReset(matchId);
}

export async function bowlNextBall(matchId = 'demo', customPayload = null) {
  const txResult = await withTransaction(async (client) => {
    const matchRes = await client.query(
      `SELECT id, title, team_a, team_b, max_overs, status, current_innings, current_seq
       FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [matchId]
    );
    const match = matchRes.rows[0];
    if (!match) {
      const err = new Error('Match not found');
      err.status = 404;
      throw err;
    }

    // If completed and triggered manually, reset cleanly first inside transaction
    if (match.status === 'completed') {
      return { completedAlready: true };
    }

    const currentInnings = Number(match.current_innings);
    const battingTeam = currentInnings === 1 ? match.team_a : match.team_b;
    const bowlingTeam = currentInnings === 1 ? match.team_b : match.team_a;

    const innBallsRes = await client.query(
      `SELECT * FROM balls
       WHERE match_id = $1 AND innings = $2
       ORDER BY seq ASC`,
      [matchId, currentInnings]
    );

    let innings1Runs = 0;
    if (currentInnings === 2) {
      const inn1Res = await client.query(
        `SELECT COALESCE(SUM(total_runs), 0)::int AS total
         FROM balls
         WHERE match_id = $1 AND innings = 1`,
        [matchId]
      );
      innings1Runs = Number(inn1Res.rows[0]?.total || 0);
    }

    const state = deriveInningsState(innBallsRes.rows, battingTeam, bowlingTeam);
    const rawDelivery = customPayload && typeof customPayload === 'object' ? customPayload : pickWeightedOutcome();
    const delivery = computeDelivery({
      runsBat: rawDelivery.runsBat ?? 0,
      extrasType: rawDelivery.extrasType ?? null,
      isWicket: rawDelivery.isWicket ?? false,
      dismissalType: rawDelivery.dismissalType ?? null,
    });

    const batter = rawDelivery.batter || state.striker;
    const bowler = rawDelivery.bowler || state.bowler;

    const { overNum, ballInOver } = getNextDeliveryPosition(state.legalBalls, delivery.isLegal);
    const newRuns = state.runs + delivery.totalRuns;
    const newWickets = state.wickets + (delivery.isWicket ? 1 : 0);
    const newLegalBalls = state.legalBalls + (delivery.isLegal ? 1 : 0);

    const scorecard = buildScorecard({
      runs: newRuns,
      wickets: newWickets,
      legalBalls: newLegalBalls,
    });
    const ballScorecard = {
      runs: scorecard.runs,
      wickets: scorecard.wickets,
      overs: scorecard.overs,
      runRate: scorecard.runRate,
    };

    const nextSeq = Number(match.current_seq) + 1;

    const insertRes = await client.query(
      `INSERT INTO balls (
         match_id, seq, innings, over_num, ball_in_over, is_legal,
         batter, bowler, runs_bat, extras_type, extras_runs, total_runs,
         is_wicket, dismissal_type, commentary, scorecard_snapshot
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NULL, $15)
       RETURNING *`,
      [
        matchId,
        nextSeq,
        currentInnings,
        overNum,
        ballInOver,
        delivery.isLegal,
        batter,
        bowler,
        delivery.runsBat,
        delivery.extrasType,
        delivery.extrasRuns,
        delivery.totalRuns,
        delivery.isWicket,
        delivery.dismissalType,
        JSON.stringify(ballScorecard),
      ]
    );

    const maxOvers = Number(match.max_overs);
    const completedOvers = Math.floor(newLegalBalls / 6);
    const inningsEnded =
      completedOvers >= maxOvers ||
      newWickets >= 10 ||
      (currentInnings === 2 && newRuns > innings1Runs);

    let nextInnings = currentInnings;
    let nextStatus = match.status;
    if (inningsEnded) {
      if (currentInnings === 1) {
        nextInnings = 2;
      } else {
        nextStatus = 'completed';
      }
    }

    await client.query(
      `UPDATE matches
       SET current_seq = $1, current_innings = $2, status = $3, updated_at = NOW()
       WHERE id = $4`,
      [nextSeq, nextInnings, nextStatus, matchId]
    );

    let overTotalRuns = null;
    if (delivery.isLegal && ballInOver === 6) {
      const overRunsRes = await client.query(
        `SELECT COALESCE(SUM(total_runs), 0)::int AS total
         FROM balls
         WHERE match_id = $1 AND innings = $2 AND over_num = $3`,
        [matchId, currentInnings, overNum]
      );
      overTotalRuns = Number(overRunsRes.rows[0]?.total || 0);
    }

    return {
      completedAlready: false,
      ballRow: insertRes.rows[0],
      endedInnings: inningsEnded ? currentInnings : null,
      matchCompleted: inningsEnded && currentInnings === 2,
      overCompleted: delivery.isLegal && ballInOver === 6 ? { overNum, overTotalRuns, innings: currentInnings } : null,
    };
  });

  if (txResult.completedAlready) {
    await resetMatch(matchId);
    return bowlNextBall(matchId, customPayload);
  }

  const ballDto = formatBallDto(txResult.ballRow);

  // 1. Broadcast ball IMMEDIATELY (non-blocking AI)
  await wsHub.broadcastBall(matchId, ballDto);

  // 2. Fire-and-forget async AI commentary (only invoke LLM if fans are connected)
  generateBallCommentary(ballDto, { useLlm: wsHub.hasSubscribers(matchId) })
    .then(async (commentary) => {
      if (!commentary) return;
      await query(
        `UPDATE balls SET commentary = $1 WHERE match_id = $2 AND seq = $3`,
        [commentary, matchId, ballDto.seq]
      );
      await wsHub.broadcastCommentary(matchId, ballDto.seq, commentary);
    })
    .catch((err) => {
      console.warn('Async commentary error:', err.message);
    });

  // 3. End of over hook: score predictions & broadcast leaderboard update
  if (txResult.overCompleted) {
    const { overNum, overTotalRuns, innings } = txResult.overCompleted;
    scoreOverPredictions(matchId, innings, overNum, overTotalRuns)
      .then((update) => wsHub.broadcastLeaderboard(matchId, update))
      .catch((err) => console.warn('Prediction scoring error:', err.message));
  }

  // 4. End of innings hook (G2 summary)
  if (txResult.endedInnings) {
    const endedInn = txResult.endedInnings;
    computeMatchFacts(matchId)
      .then((facts) => generateInningsSummary(endedInn, facts))
      .then(async ({ summary, highlights }) => {
        await query(
          `INSERT INTO innings_summaries (match_id, innings, summary, highlights)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (match_id, innings) DO UPDATE SET summary = EXCLUDED.summary, highlights = EXCLUDED.highlights`,
          [matchId, endedInn, summary, JSON.stringify(highlights)]
        );
        await wsHub.broadcastInningsSummary(matchId, { innings: endedInn, summary, highlights });
      })
      .catch((err) => console.warn('Innings summary error:', err.message));
  }

  // 5. Loop cleanly 6s after Innings 2 ends
  if (txResult.matchCompleted && !resetTimeout) {
    resetTimeout = setTimeout(async () => {
      resetTimeout = null;
      try {
        await resetMatch(matchId);
      } catch (err) {
        console.error('Match loop reset failed:', err);
      }
    }, 6000);
  }

  return ballDto;
}

export function startSimulator(intervalMs = env.simIntervalMs) {
  if (simInterval) return;

  simInterval = setInterval(async () => {
    if (isTickRunning || resetTimeout) return;
    isTickRunning = true;
    try {
      const res = await query(`SELECT status FROM matches WHERE id = 'demo'`);
      if (res.rows[0]?.status === 'live') {
        await bowlNextBall('demo');
      }
    } catch (err) {
      console.error('Simulator tick error:', err.message);
    } finally {
      isTickRunning = false;
    }
  }, intervalMs);
}

export function stopSimulator() {
  if (simInterval) {
    clearInterval(simInterval);
    simInterval = null;
  }
  if (resetTimeout) {
    clearTimeout(resetTimeout);
    resetTimeout = null;
  }
}

let lastServerlessTickAt = 0;

/**
 * On serverless platforms (Vercel) where persistent setInterval loops cannot run,
 * advance the demo match at most once per simIntervalMs when polled by clients.
 */
export async function maybeAdvanceServerlessDemo() {
  if (process.env.VERCEL !== '1') return;
  const now = Date.now();
  if (now - lastServerlessTickAt < env.simIntervalMs) return;
  lastServerlessTickAt = now;

  try {
    const res = await query(`SELECT status, updated_at FROM matches WHERE id = 'demo'`);
    const row = res.rows[0];
    if (!row) return;
    const elapsedMs = now - new Date(row.updated_at).getTime();

    if (row.status === 'live' && elapsedMs >= env.simIntervalMs) {
      await bowlNextBall('demo');
    } else if (row.status === 'completed' && elapsedMs >= 6000) {
      await resetMatch('demo');
    }
  } catch (err) {
    console.warn('Serverless demo tick error:', err.message);
  }
}
