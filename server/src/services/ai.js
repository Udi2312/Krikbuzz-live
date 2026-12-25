import { env } from '../config/env.js';

const PROFANITY_REGEX =
  /\b(fuck|fucking|shit|shitty|bitch|asshole|bastard|cunt|slut|whore|dick|cock|pussy|nigger|nigga|faggot|fag|retard|retarded|moron|idiot|kill yourself|kys|die in a fire|hate you|racist|terrorist)\b/i;

const REFUSAL_MESSAGE = 'I cannot answer that from the current match data.';

function hasLlmKey() {
  if (env.llmProvider === 'gemini' && env.geminiApiKey) return 'gemini';
  if (env.llmProvider === 'groq' && env.groqApiKey) return 'groq';
  return 'mock';
}

async function callLlm({ systemPrompt, userPrompt, temperature = 0.2, timeoutMs = 4000, jsonMode = false }) {
  const provider = hasLlmKey();
  if (provider === 'mock') {
    throw new Error('MOCK_MODE');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (provider === 'groq') {
      const body = {
        model: 'llama-3.1-8b-instant',
        temperature,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      };
      if (jsonMode) {
        body.response_format = { type: 'json_object' };
      }

      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.groqApiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`Groq API error ${res.status}`);
      }
      const data = await res.json();
      return data.choices?.[0]?.message?.content?.trim() || '';
    }

    if (provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        env.geminiApiKey
      )}`;
      const generationConfig = {
        temperature,
      };
      if (jsonMode) {
        generationConfig.responseMimeType = 'application/json';
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`Gemini API error ${res.status}`);
      }
      const data = await res.json();
      return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
    }

    throw new Error('Unsupported provider');
  } finally {
    clearTimeout(timer);
  }
}

export function fallbackBallCommentary(ball) {
  const { batter, bowler, runsBat, extrasType, isWicket, dismissalType } = ball;
  if (isWicket) {
    return `OUT! ${bowler} dismisses ${batter} (${dismissalType || 'caught'}) — big breakthrough!`;
  }
  if (extrasType === 'wide') {
    return `Wide ball from ${bowler}, straying down leg for an extra run.`;
  }
  if (extrasType === 'noball') {
    return `No-ball by ${bowler}! ${batter} picks up ${runsBat > 0 ? `${runsBat} off the bat plus ` : ''}a free extra.`;
  }
  if (runsBat === 6) {
    return `MAXIMUM! ${batter} launches ${bowler} high and handsome over the ropes for six!`;
  }
  if (runsBat === 4) {
    return `FOUR! Crisp timing from ${batter}, racing away off ${bowler}'s delivery.`;
  }
  if (runsBat === 0) {
    return `Tidy dot ball from ${bowler}, keeping ${batter} quiet.`;
  }
  return `${batter} works ${bowler} away cleanly for ${runsBat} ${runsBat === 1 ? 'run' : 'runs'}.`;
}

export async function generateBallCommentary(ballEvent) {
  const systemPrompt =
    'You are a crisp cricket commentator. Write exactly ONE lively sentence (max 20 words) describing ONLY this delivery. Do not invent fielders, stadium names, or stats not in the input.';

  const inputPayload = {
    batter: ballEvent.batter,
    bowler: ballEvent.bowler,
    runsBat: ballEvent.runsBat,
    extrasType: ballEvent.extrasType,
    isWicket: ballEvent.isWicket,
    dismissalType: ballEvent.dismissalType,
    over: ballEvent.over,
    ballInOver: ballEvent.ballInOver,
    scorecard: ballEvent.scorecard,
  };

  try {
    const text = await callLlm({
      systemPrompt,
      userPrompt: JSON.stringify(inputPayload),
      temperature: 0.5,
      timeoutMs: 4000,
    });
    return text || fallbackBallCommentary(ballEvent);
  } catch {
    return fallbackBallCommentary(ballEvent);
  }
}

export async function moderateChatMessage(text) {
  if (PROFANITY_REGEX.test(text)) {
    return { allowed: false, reason: 'Abusive or profane language detected' };
  }

  if (hasLlmKey() === 'mock') {
    return { allowed: true, reason: 'Clean message' };
  }

  const systemPrompt =
    'Classify if this cricket fan chat message contains hate speech, slurs, harassment, threats, or explicit abuse. Friendly sports banter like \'RCB is choking\' or \'bad bowling\' is ALLOWED. Respond ONLY with JSON: {"allowed": true/false, "reason": "..."}.';

  try {
    const raw = await callLlm({
      systemPrompt,
      userPrompt: text,
      temperature: 0,
      timeoutMs: 3500,
      jsonMode: true,
    });
    const parsed = JSON.parse(raw);
    if (typeof parsed.allowed === 'boolean') {
      return { allowed: parsed.allowed, reason: parsed.reason || '' };
    }
    return { allowed: true, reason: 'Allowed' };
  } catch {
    // Fail open only after fast regex pre-filter passed
    return { allowed: true, reason: 'Allowed (fallback)' };
  }
}

function deterministicAskMatch(question, matchFacts) {
  const q = question.toLowerCase();

  // Out-of-scope keywords that are never in matchFacts
  const outOfScopePatterns = [
    /\b(weather|rain|temperature|forecast|humidity|wind|pitch report|stadium|venue|city|crowd|attendance)\b/,
    /\b(world cup|ipl|ashes|1983|2011|2019|2023|career|odi|test match|ipl auction|salary|wife|age|born)\b/,
    /\b(who will win|predict|prediction|tomorrow|next match)\b/,
  ];
  if (outOfScopePatterns.some((re) => re.test(q))) {
    return REFUSAL_MESSAGE;
  }

  if (!matchFacts || matchFacts.matchInfo.totalBallsRecorded === 0) {
    return REFUSAL_MESSAGE;
  }

  const { batters, bowlers, inningsScorecards, overByOver, fallOfWickets, matchInfo } = matchFacts;
  const currentInn =
    inningsScorecards.find((s) => s.innings === matchInfo.currentInnings) ||
    inningsScorecards[inningsScorecards.length - 1];

  // Top scorer / most runs
  if (/\b(top scorer|highest scorer|most runs|leading scorer|best batter|top batter)\b/.test(q)) {
    const top = batters[0];
    if (!top) return REFUSAL_MESSAGE;
    return `${top.name} is the top scorer with ${top.runs} runs off ${top.balls} balls (SR ${top.strikeRate}).`;
  }

  // Best bowler / most wickets
  if (/\b(best bowler|top bowler|most wickets|leading wicket|highest wickets)\b/.test(q)) {
    const best = bowlers[0];
    if (!best) return REFUSAL_MESSAGE;
    return `${best.name} is the best bowler so far with ${best.wickets} wicket${best.wickets === 1 ? '' : 's'} for ${best.runsConceded} runs in ${best.overs} overs (Econ ${best.economy}).`;
  }

  // Specific over query e.g. "runs in over 2" or "last over"
  const specificOverMatch = q.match(/\bover\s+(\d+)\b/);
  if (specificOverMatch) {
    const targetOver = Number(specificOverMatch[1]);
    const overEntries = overByOver.filter((o) => o.over === targetOver);
    if (overEntries.length === 0) return REFUSAL_MESSAGE;
    const latest = overEntries[overEntries.length - 1];
    return `In Innings ${latest.innings}, Over ${latest.over} produced ${latest.runs} runs and ${latest.wickets} wicket${latest.wickets === 1 ? '' : 's'}.`;
  }

  if (/\b(last over|previous over|recent over)\b/.test(q)) {
    const latestOver = overByOver[overByOver.length - 1];
    if (!latestOver) return REFUSAL_MESSAGE;
    return `In the latest over (Innings ${latestOver.innings}, Over ${latestOver.over}), ${latestOver.runs} runs were scored with ${latestOver.wickets} wicket${latestOver.wickets === 1 ? '' : 's'}.`;
  }

  // Current score / run rate / overs / wickets
  if (/\b(score|total|wickets|overs|run rate|crr|how many runs)\b/.test(q)) {
    if (!currentInn) return REFUSAL_MESSAGE;
    return `${matchInfo.teamA} vs ${matchInfo.teamB} (Innings ${currentInn.innings}): ${currentInn.runs}/${currentInn.wickets} in ${currentInn.overs} overs (CRR ${currentInn.runRate}).`;
  }

  // Fall of wickets
  if (/\b(fall of wickets|fow|who got out|dismissed)\b/.test(q)) {
    if (fallOfWickets.length === 0) {
      return 'No wickets have fallen yet in the match.';
    }
    const summary = fallOfWickets
      .map((w) => `${w.wicketNum}-${w.score} (${w.batter}, ${w.over} ov)`)
      .join('; ');
    return `Fall of wickets: ${summary}.`;
  }

  // Specific player lookup
  const matchedBatter = batters.find((b) => q.includes(b.name.toLowerCase()) || q.includes(b.name.split(' ').pop().toLowerCase()));
  if (matchedBatter) {
    return `${matchedBatter.name} has scored ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes, SR ${matchedBatter.strikeRate})${matchedBatter.isOut ? ' (out)' : ' (not out)'}.`;
  }

  const matchedBowler = bowlers.find((bw) => q.includes(bw.name.toLowerCase()) || q.includes(bw.name.split(' ').pop().toLowerCase()));
  if (matchedBowler) {
    return `${matchedBowler.name} has bowled ${matchedBowler.overs} overs, conceding ${matchedBowler.runsConceded} runs and taking ${matchedBowler.wickets} wicket${matchedBowler.wickets === 1 ? '' : 's'} (Econ ${matchedBowler.economy}).`;
  }

  return REFUSAL_MESSAGE;
}

export async function askMatch(question, matchFacts) {
  if (hasLlmKey() === 'mock') {
    return deterministicAskMatch(question, matchFacts);
  }

  const systemPrompt =
    "You are Krikbuzz Match Assistant. Answer the user's question using ONLY the provided MATCH_DATA JSON. NEVER invent, guess, or extrapolate any number, player, or historical fact not explicitly in MATCH_DATA. If the answer cannot be determined from MATCH_DATA (for example, weather, external history, or players not in the match), respond: 'I cannot answer that from the current match data.' Keep answers concise and accurate.";

  const userPrompt = `MATCH_DATA:\n${JSON.stringify(matchFacts)}\n\nQUESTION: ${question}`;

  try {
    const answer = await callLlm({
      systemPrompt,
      userPrompt,
      temperature: 0,
      timeoutMs: 6000,
    });
    return answer || REFUSAL_MESSAGE;
  } catch {
    return deterministicAskMatch(question, matchFacts);
  }
}

function deterministicInningsSummary(innings, matchFacts) {
  const scorecard = matchFacts.inningsScorecards.find((s) => s.innings === innings);
  const innBatters = matchFacts.batters.filter((b) => b.innings === innings);
  const innBowlers = matchFacts.bowlers.filter((bw) => bw.innings === innings);
  const innOvers = matchFacts.overByOver.filter((o) => o.innings === innings);

  const topBatter = innBatters[0];
  const topBowler = innBowlers[0];
  const biggestOver = [...innOvers].sort((a, b) => b.runs - a.runs)[0];

  const totalStr = scorecard ? `${scorecard.runs}/${scorecard.wickets} in ${scorecard.overs} overs (RR ${scorecard.runRate})` : 'completed';
  const summary = `Innings ${innings} concluded at ${totalStr}. ${
    topBatter ? `${topBatter.name} led the batting charge with ${topBatter.runs} off ${topBatter.balls} balls.` : ''
  }`.trim();

  const highlights = [
    topBatter
      ? `Top Scorer: ${topBatter.name} — ${topBatter.runs} (${topBatter.balls}b, ${topBatter.fours}x4, ${topBatter.sixes}x6)`
      : `Final Total: ${totalStr}`,
    topBowler
      ? `Pick of the Bowlers: ${topBowler.name} — ${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.overs} overs`
      : `Run Rate: ${scorecard?.runRate ?? 0}`,
    biggestOver
      ? `Momentum Over: Over ${biggestOver.over} yielded ${biggestOver.runs} runs`
      : `Completed overs: ${scorecard?.overs ?? '0.0'}`,
  ];

  return { summary, highlights };
}

export async function generateInningsSummary(innings, matchFacts) {
  if (hasLlmKey() === 'mock') {
    return deterministicInningsSummary(innings, matchFacts);
  }

  const systemPrompt =
    'Summarize this cricket innings using ONLY the provided MATCH_DATA JSON. Respond ONLY with JSON: {"summary": "2-sentence overview", "highlights": ["highlight 1", "highlight 2", "highlight 3"]}.';

  try {
    const raw = await callLlm({
      systemPrompt,
      userPrompt: `Innings ${innings} MATCH_DATA:\n${JSON.stringify(matchFacts)}`,
      temperature: 0.2,
      timeoutMs: 6000,
      jsonMode: true,
    });
    const parsed = JSON.parse(raw);
    if (typeof parsed.summary === 'string' && Array.isArray(parsed.highlights) && parsed.highlights.length >= 1) {
      return {
        summary: parsed.summary,
        highlights: parsed.highlights.slice(0, 3).map(String),
      };
    }
    return deterministicInningsSummary(innings, matchFacts);
  } catch {
    return deterministicInningsSummary(innings, matchFacts);
  }
}
