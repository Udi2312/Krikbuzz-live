import React, { useEffect, useState } from 'react';
import { Lock, CheckCircle2, Trophy, Sparkles } from 'lucide-react';
import { api, ApiError } from '../api/client';

const BUCKET_OPTIONS = [
  { value: '0-5', label: '0–5 runs', hint: 'Tight bowling' },
  { value: '6-10', label: '6–10 runs', hint: 'Steady scoring' },
  { value: '11+', label: '11+ runs', hint: 'Big hitting' },
];

export default function PredictionPanel({
  matchId = 'demo',
  match,
  user,
  onRequireAuth,
  lastLeaderboardEvent,
  onToast,
}) {
  const [myPredictions, setMyPredictions] = useState([]);
  const [loadingPreds, setLoadingPreds] = useState(false);
  const [submittingBucket, setSubmittingBucket] = useState(null);

  const currentInnings = match?.innings ?? 1;
  const maxOvers = match?.maxOvers ?? 5;
  const currentStartedOver = match?.currentStartedOver ?? 0;

  // Next unlocked over in current innings, or Over 1 of Innings 2 if Innings 1 is on final over
  let targetInnings = currentInnings;
  let targetOver = currentStartedOver + 1;
  let allLocked = match?.status === 'completed';

  if (targetOver > maxOvers) {
    if (currentInnings === 1) {
      targetInnings = 2;
      targetOver = 1;
    } else {
      allLocked = true;
    }
  }

  useEffect(() => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    let active = true;
    setLoadingPreds(true);
    api
      .getMyPredictions(matchId)
      .then((res) => {
        if (active) setMyPredictions(res.predictions || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingPreds(false);
      });
    return () => {
      active = false;
    };
  }, [matchId, user, lastLeaderboardEvent]);

  const existingForTarget = myPredictions.find(
    (p) => p.innings === targetInnings && p.over === targetOver
  );

  async function handlePredict(bucket) {
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmittingBucket(bucket);
    try {
      const res = await api.submitPrediction(matchId, {
        innings: targetInnings,
        over: targetOver,
        bucket,
      });
      setMyPredictions((prev) => [res.prediction, ...prev]);
      onToast?.({ type: 'success', text: `Prediction locked: Over ${targetOver} -> ${bucket}` });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to submit prediction';
      onToast?.({ type: 'error', text: msg });
    } finally {
      setSubmittingBucket(null);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <span>Predict Next Over</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Exact = +10 pts • Adjacent = +3 pts • Miss = 0 pts
            </p>
          </div>
          {!allLocked && (
            <span className="rounded-full bg-emerald-500/15 border border-emerald-500/40 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
              Inn {targetInnings} • Over {targetOver}
            </span>
          )}
        </div>

        {allLocked ? (
          <div className="flex items-center gap-2 rounded-lg bg-slate-800/80 border border-slate-700 p-3 text-xs text-slate-300">
            <Lock className="h-4 w-4 text-amber-400 shrink-0" />
            <span>All overs are locked or match is wrapping up. Next match starts shortly!</span>
          </div>
        ) : existingForTarget ? (
          <div className="flex items-center justify-between rounded-lg bg-emerald-950/50 border border-emerald-500/40 p-3">
            <div className="flex items-center gap-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                You predicted <strong>{existingForTarget.bucket} runs</strong> for Inn{' '}
                {targetInnings} Over {targetOver}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-emerald-400">Locked In</span>
          </div>
        ) : (
          <>
            {currentStartedOver > 0 && (
              <div className="mb-3 flex items-center gap-2 rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 text-[11px] text-amber-300">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Over {currentStartedOver} is in progress &amp; locked. Predict Over {targetOver} before its first ball!
                </span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {BUCKET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={submittingBucket !== null}
                  onClick={() => handlePredict(opt.value)}
                  className="flex flex-col items-center justify-center rounded-xl border border-slate-700 bg-slate-800/80 px-2 py-3 text-center transition hover:border-emerald-500 hover:bg-emerald-950/40 active:scale-95 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                >
                  <span className="text-sm font-extrabold text-white">{opt.label}</span>
                  <span className="text-[11px] text-slate-400 mt-0.5">{opt.hint}</span>
                </button>
              ))}
            </div>

            {!user && (
              <p className="mt-2.5 text-center text-xs text-slate-400">
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="font-semibold text-emerald-400 hover:underline focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded"
                >
                  Sign in
                </button>{' '}
                to submit predictions and climb the leaderboard.
              </p>
            )}
          </>
        )}
      </section>

      {user && (
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5 flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-amber-400" />
            <span>Your Predictions</span>
          </h3>

          {loadingPreds ? (
            <div className="h-10 animate-pulse rounded bg-slate-800" />
          ) : myPredictions.length === 0 ? (
            <p className="text-xs text-slate-500">
              No predictions yet—pick a bucket above before the next over begins!
            </p>
          ) : (
            <div className="space-y-1.5">
              {myPredictions.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg bg-slate-950/60 border border-slate-800/80 px-3 py-2 text-xs"
                >
                  <span className="text-slate-300">
                    Inn {p.innings} • Over {p.over} —{' '}
                    <strong className="text-white">{p.bucket}</strong>
                  </span>
                  {p.pointsAwarded === null ? (
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                      Pending
                    </span>
                  ) : (
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                        p.pointsAwarded === 10
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : p.pointsAwarded === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      +{p.pointsAwarded} pts
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
