export const BUCKETS = ['0-5', '6-10', '11+'];

/**
 * Compute legality, extras runs, and total runs for a single delivery.
 * Wides and no-balls never advance the legal delivery counter.
 */
export function computeDelivery({ runsBat = 0, extrasType = null, isWicket = false, dismissalType = null }) {
  const safeRunsBat = Number.isFinite(Number(runsBat)) ? Math.max(0, Math.trunc(Number(runsBat))) : 0;
  const normalizedExtras = extrasType === 'wide' || extrasType === 'noball' ? extrasType : null;
  const isLegal = normalizedExtras === null;
  const extrasRuns = normalizedExtras ? 1 : 0;
  const effectiveRunsBat = normalizedExtras === 'wide' ? 0 : safeRunsBat;
  const totalRuns = effectiveRunsBat + extrasRuns;

  return {
    isLegal,
    runsBat: effectiveRunsBat,
    extrasType: normalizedExtras,
    extrasRuns,
    totalRuns,
    isWicket: Boolean(isWicket),
    dismissalType: isWicket ? (dismissalType || 'caught') : null,
  };
}

/**
 * Format legal ball count as cricket overs (e.g., 5 -> "0.5", 6 -> "1.0", 13 -> "2.1").
 */
export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Math.trunc(Number(legalBalls) || 0));
  const completedOvers = Math.floor(safeBalls / 6);
  const ballsRem = safeBalls % 6;
  return `${completedOvers}.${ballsRem}`;
}

/**
 * Compute 1-indexed active over number from completed legal balls.
 */
export function getCurrentOver(legalBalls) {
  const safeBalls = Math.max(0, Math.trunc(Number(legalBalls) || 0));
  return Math.floor(safeBalls / 6) + 1;
}

/**
 * Compute run rate rounded to 2 decimal places; 0 when no legal balls have been bowled.
 */
export function calculateRunRate(totalRuns, legalBalls) {
  const safeBalls = Math.max(0, Math.trunc(Number(legalBalls) || 0));
  if (safeBalls === 0) return 0;
  return Number(((totalRuns / safeBalls) * 6).toFixed(2));
}

/**
 * Build a scorecard object from cumulative innings totals.
 */
export function buildScorecard({ runs = 0, wickets = 0, legalBalls = 0 }) {
  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    currentOver: getCurrentOver(legalBalls),
  };
}

/**
 * Compute over_num (1-indexed) and ball_in_over (0..6) for the next delivery
 * given the legal balls already bowled in the current innings BEFORE this delivery.
 */
export function getNextDeliveryPosition(legalBallsBefore, isLegal) {
  const safeBefore = Math.max(0, Math.trunc(Number(legalBallsBefore) || 0));
  const overNum = Math.floor(safeBefore / 6) + 1;
  const completedInOverBefore = safeBefore % 6;
  const ballInOver = isLegal ? completedInOverBefore + 1 : completedInOverBefore;
  return { overNum, ballInOver };
}

/**
 * Determine if a prediction for (innings, over) is locked.
 * Once the first delivery (legal or extra) of over N has been bowled, over N is locked.
 */
export function isOverLocked({ targetInnings, targetOver, currentInnings, currentStartedOver }) {
  if (targetInnings < currentInnings) return true;
  if (targetInnings === currentInnings && targetOver <= currentStartedOver) return true;
  return false;
}

/**
 * Map total runs in an over to its prediction bucket.
 */
export function getBucketForRuns(overRuns) {
  if (overRuns <= 5) return '0-5';
  if (overRuns <= 10) return '6-10';
  return '11+';
}

/**
 * Score a prediction against actual runs in an over.
 * Exact bucket = 10, adjacent = 3, opposite (0-5 vs 11+) = 0.
 */
export function scorePrediction(predictedBucket, overRuns) {
  const predIdx = BUCKETS.indexOf(predictedBucket);
  if (predIdx === -1) {
    throw new Error(`Invalid prediction bucket: ${predictedBucket}`);
  }
  const actualBucket = getBucketForRuns(overRuns);
  const actualIdx = BUCKETS.indexOf(actualBucket);
  const diff = Math.abs(predIdx - actualIdx);
  if (diff === 0) return { points: 10, actualBucket, isCorrect: true };
  if (diff === 1) return { points: 3, actualBucket, isCorrect: false };
  return { points: 0, actualBucket, isCorrect: false };
}
