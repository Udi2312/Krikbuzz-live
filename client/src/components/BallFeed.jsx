import React from 'react';
import { Activity } from 'lucide-react';
import InningsSummary from './InningsSummary';

function getOutcomeBadge(ball) {
  if (ball.isWicket) return { text: 'W', cls: 'bg-rose-600 text-white' };
  if (ball.extrasType === 'wide') return { text: 'WD', cls: 'bg-amber-500/20 text-amber-300 border border-amber-500/40' };
  if (ball.extrasType === 'noball') return { text: `${ball.totalRuns}NB`, cls: 'bg-amber-500/20 text-amber-300 border border-amber-500/40' };
  if (ball.runsBat === 6) return { text: '6', cls: 'bg-purple-600 text-white' };
  if (ball.runsBat === 4) return { text: '4', cls: 'bg-emerald-600 text-white' };
  return { text: String(ball.runsBat), cls: 'bg-slate-800 text-slate-200' };
}

export default function BallFeed({ balls, summaries, isLoading }) {
  if (isLoading && balls.length === 0) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="animate-pulse rounded-xl bg-slate-900 p-3.5 border border-slate-800">
            <div className="h-4 w-32 bg-slate-800 rounded mb-2" />
            <div className="h-3 w-full bg-slate-800 rounded" />
          </div>
        ))}
      </div>
    );
  }

  const orderedBalls = [...balls].reverse();

  return (
    <div>
      <InningsSummary summaries={summaries} />

      {orderedBalls.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/50 p-8 text-center">
          <Activity className="mx-auto h-8 w-8 text-slate-500 mb-2" />
          <p className="text-sm font-medium text-slate-300">Match is about to begin</p>
          <p className="text-xs text-slate-500 mt-1">
            Live deliveries will appear here automatically every 3 seconds.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {orderedBalls.map((ball) => {
            const badge = getOutcomeBadge(ball);
            const overLabel = `${Math.max(0, ball.over - 1)}.${ball.ballInOver}`;

            return (
              <article
                key={ball.seq}
                className={`rounded-xl border p-3.5 transition ${
                  ball.isWicket
                    ? 'border-rose-500/40 bg-rose-950/20'
                    : ball.runsBat >= 4
                    ? 'border-emerald-500/30 bg-slate-900'
                    : 'border-slate-800 bg-slate-900/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`inline-flex h-8 min-w-[32px] items-center justify-center rounded-lg px-1.5 text-xs font-extrabold tabular-nums shrink-0 ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className="font-mono font-semibold text-slate-200">
                          Inn {ball.innings} • {overLabel}
                        </span>
                        <span>•</span>
                        <span className="truncate">
                          {ball.bowler} to <strong className="text-white">{ball.batter}</strong>
                        </span>
                      </div>
                      <div className="mt-1 text-xs sm:text-sm text-slate-200 min-h-[20px]">
                        {ball.commentary ? (
                          <p className="animate-commentary leading-snug">{ball.commentary}</p>
                        ) : (
                          <span className="text-xs italic text-slate-500">
                            {ball.isWicket
                              ? `Wicket! ${ball.batter} dismissed.`
                              : `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} — AI commentary arriving...`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="text-[11px] font-mono text-slate-500 shrink-0">
                    #{ball.seq}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
