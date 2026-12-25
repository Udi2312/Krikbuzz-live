import { query } from '../config/db.js';
import { calculateRunRate, formatOvers } from './cricket.js';

export async function computeMatchFacts(matchId) {
  const matchRes = await query(
    `SELECT id, title, team_a, team_b, max_overs, status, current_innings, current_seq
     FROM matches
     WHERE id = $1`,
    [matchId]
  );
  const match = matchRes.rows[0];
  if (!match) return null;

  const ballsRes = await query(
    `SELECT * FROM balls
     WHERE match_id = $1
     ORDER BY seq ASC`,
    [matchId]
  );
  const balls = ballsRes.rows;

  const inningsMap = new Map();
  const batterMap = new Map();
  const bowlerMap = new Map();
  const overMap = new Map();
  const fallOfWickets = [];

  for (const ball of balls) {
    const inn = Number(ball.innings);
    if (!inningsMap.has(inn)) {
      inningsMap.set(inn, { innings: inn, runs: 0, wickets: 0, legalBalls: 0 });
    }
    const innStat = inningsMap.get(inn);
    innStat.runs += Number(ball.total_runs);
    if (ball.is_wicket) innStat.wickets += 1;
    if (ball.is_legal) innStat.legalBalls += 1;

    // Batter stats (wides do not count as balls faced)
    const batterKey = `${inn}:${ball.batter}`;
    if (!batterMap.has(batterKey)) {
      batterMap.set(batterKey, {
        name: ball.batter,
        innings: inn,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
      });
    }
    const bStat = batterMap.get(batterKey);
    bStat.runs += Number(ball.runs_bat);
    if (ball.extras_type !== 'wide') {
      bStat.balls += 1;
    }
    if (Number(ball.runs_bat) === 4) bStat.fours += 1;
    if (Number(ball.runs_bat) === 6) bStat.sixes += 1;
    if (ball.is_wicket) bStat.isOut = true;

    // Bowler stats
    const bowlerKey = `${inn}:${ball.bowler}`;
    if (!bowlerMap.has(bowlerKey)) {
      bowlerMap.set(bowlerKey, {
        name: ball.bowler,
        innings: inn,
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
      });
    }
    const bwStat = bowlerMap.get(bowlerKey);
    if (ball.is_legal) bwStat.legalBalls += 1;
    bwStat.runsConceded += Number(ball.total_runs);
    if (ball.is_wicket) bwStat.wickets += 1;

    // Over-by-over stats
    const overKey = `${inn}:${ball.over_num}`;
    if (!overMap.has(overKey)) {
      overMap.set(overKey, {
        innings: inn,
        over: Number(ball.over_num),
        runs: 0,
        wickets: 0,
      });
    }
    const oStat = overMap.get(overKey);
    oStat.runs += Number(ball.total_runs);
    if (ball.is_wicket) oStat.wickets += 1;

    // Fall of wickets
    if (ball.is_wicket) {
      fallOfWickets.push({
        innings: inn,
        wicketNum: innStat.wickets,
        score: `${innStat.runs}/${innStat.wickets}`,
        over: formatOvers(innStat.legalBalls),
        batter: ball.batter,
        bowler: ball.bowler,
      });
    }
  }

  const inningsScorecards = Array.from(inningsMap.values()).map((s) => ({
    innings: s.innings,
    runs: s.runs,
    wickets: s.wickets,
    legalBalls: s.legalBalls,
    overs: formatOvers(s.legalBalls),
    runRate: calculateRunRate(s.runs, s.legalBalls),
  }));

  const batters = Array.from(batterMap.values())
    .map((b) => ({
      ...b,
      strikeRate: b.balls === 0 ? 0 : Number(((b.runs / b.balls) * 100).toFixed(2)),
    }))
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls);

  const bowlers = Array.from(bowlerMap.values())
    .map((bw) => ({
      ...bw,
      overs: formatOvers(bw.legalBalls),
      economy: calculateRunRate(bw.runsConceded, bw.legalBalls),
    }))
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);

  const overByOver = Array.from(overMap.values()).sort(
    (a, b) => a.innings - b.innings || a.over - b.over
  );

  const recentBalls = balls.slice(-12).map((b) => ({
    seq: Number(b.seq),
    innings: Number(b.innings),
    over: Number(b.over_num),
    ballInOver: Number(b.ball_in_over),
    batter: b.batter,
    bowler: b.bowler,
    runsBat: Number(b.runs_bat),
    extrasType: b.extras_type ?? null,
    totalRuns: Number(b.total_runs),
    isWicket: Boolean(b.is_wicket),
  }));

  return {
    matchInfo: {
      id: match.id,
      title: match.title,
      teamA: match.team_a,
      teamB: match.team_b,
      maxOvers: Number(match.max_overs),
      status: match.status,
      currentInnings: Number(match.current_innings),
      totalBallsRecorded: balls.length,
    },
    inningsScorecards,
    batters,
    bowlers,
    overByOver,
    fallOfWickets,
    recentBalls,
  };
}
