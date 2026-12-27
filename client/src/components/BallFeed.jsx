import React from 'react';
import { Activity } from 'lucide-react';
import InningsSummary from './InningsSummary';

function getOutcomeBadge(ball) {
  if (ball.isWicket) return { text: 'W', cls: 'bg-red-600 text-white' };
  if (ball.extrasType === 'wide') return { text: 'WD', cls: 'bg-amber-100 text-amber-800 border border-amber-300' };
  if (ball.extrasType === 'noball') return { text: `${ball.totalRuns}NB`, cls: 'bg-amber-100 text-amber-800 border border-amber-300' };
  if (ball.runsBat === 6) return { text: '6', cls: 'bg-purple-600 text-white' };
  if (ball.runsBat === 4) return { text: '4', cls: 'bg-[#009270] text-white' };
  return { text: String(ball.runsBat), cls: 'bg-slate-100 text-slate-700 border border-slate-200' };
}

export default function BallFeed({ balls, summaries, isLoading }) {
  if (isLoading && balls.length === 0) {
    return (
      <div className="space-y-2.5">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="animate-pulse rounded-xl bg-white p-3.5 border border-slate-200">
            <div className="h-4 w-32 bg-slate-200 rounded mb-2" />
            <div className="h-3 w-full bg-slate-200 rounded" />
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
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Activity className="mx-auto h-8 w-8 text-slate-400 mb-2" />
          <p className="text-sm font-bold text-slate-700">Match is about to begin</p>
          <p className="text-xs text-slate-500 mt-1">
            Live deliveries will appear here automatically every 3 seconds.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm overflow-hidden">
          {orderedBalls.map((ball) => {
            const badge = getOutcomeBadge(ball);
            const overLabel = `${Math.max(0, ball.over - 1)}.${ball.ballInOver}`;

            return (
              <article
                key={ball.seq}
                className={`p-3.5 transition ${
                  ball.isWicket
                    ? 'bg-red-50/70'
                    : ball.runsBat >= 4
                    ? 'bg-emerald-50/40'
                    : 'bg-white'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1 shrink-0 pt-0.5">
                    <span className="text-xs font-extrabold font-mono text-slate-700">
                      {overLabel}
                    </span>
                    <span
                      className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-full px-1.5 text-xs font-extrabold tabular-nums ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                      <span className="truncate">
                        {ball.bowler} to <strong className="text-slate-900">{ball.batter}</strong>
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                        Inn {ball.innings}
                      </span>
                    </div>
                    <div className="text-xs sm:text-sm text-slate-800 leading-snug">
                      {ball.commentary ? (
                        <p className="animate-commentary">{ball.commentary}</p>
                      ) : (
                        <span className="text-xs italic text-slate-400">
                          {ball.isWicket
                            ? `OUT! ${ball.batter} dismissed.`
                            : `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} — commentary loading...`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
