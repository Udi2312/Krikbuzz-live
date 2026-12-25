import React from 'react';
import { Award } from 'lucide-react';

export default function Leaderboard({ leaderboard, isLoading, currentUserId }) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
          <Award className="h-4 w-4 text-emerald-400" />
          <span>Live Leaderboard</span>
        </h2>
        <span className="text-[11px] text-slate-400">{leaderboard.length} players</span>
      </div>

      {isLoading && leaderboard.length === 0 ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-800" />
          ))}
        </div>
      ) : leaderboard.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
          No leaderboard entries yet — make a prediction to get on the board!
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Fan</th>
                <th className="px-3 py-2 text-right">Exact</th>
                <th className="px-3 py-2 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {leaderboard.map((row) => {
                const isMe = currentUserId && row.userId === currentUserId;
                return (
                  <tr
                    key={row.userId}
                    className={isMe ? 'bg-emerald-950/30 font-semibold' : 'bg-slate-900/50'}
                  >
                    <td className="px-3 py-2 font-mono text-slate-400">#{row.rank}</td>
                    <td className="px-3 py-2 text-white">
                      {row.name}
                      {isMe && (
                        <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          You
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-300 tabular-nums">
                      {row.correctCount}/{row.totalPredictions}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-emerald-400 tabular-nums">
                      {row.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
