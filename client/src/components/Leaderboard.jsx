import React from 'react';
import { Award } from 'lucide-react';

export default function Leaderboard({ leaderboard, isLoading, currentUserId }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
          <Award className="h-4 w-4 text-[#009270]" />
          <span>Live Leaderboard</span>
        </h2>
        <span className="text-[11px] font-medium text-slate-500">{leaderboard.length} players</span>
      </div>

      {isLoading && leaderboard.length === 0 ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : leaderboard.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
          No leaderboard entries yet — make a prediction to get on the board!
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Fan</th>
                <th className="px-3 py-2 text-right">Exact</th>
                <th className="px-3 py-2 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leaderboard.map((row) => {
                const isMe = currentUserId && row.userId === currentUserId;
                return (
                  <tr key={row.userId} className={isMe ? 'bg-emerald-50/70 font-semibold' : 'bg-white'}>
                    <td className="px-3 py-2 font-mono text-slate-500">#{row.rank}</td>
                    <td className="px-3 py-2 text-slate-900">
                      {row.name}
                      {isMe && (
                        <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-[#007a5e]">
                          You
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-600 tabular-nums">
                      {row.correctCount}/{row.totalPredictions}
                    </td>
                    <td className="px-3 py-2 text-right font-extrabold text-[#009270] tabular-nums">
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
