import React from 'react';
import { Sparkles } from 'lucide-react';

export default function InningsSummary({ summaries }) {
  if (!summaries || summaries.length === 0) return null;

  return (
    <div className="space-y-3 mb-4">
      {summaries.map((item) => (
        <section
          key={item.innings}
          aria-label={`Innings ${item.innings} AI Summary`}
          className="rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/60 to-slate-900 p-4 shadow"
        >
          <div className="flex items-center gap-2 mb-2">
            <Sparkles className="h-4 w-4 text-emerald-400 shrink-0" />
            <h3 className="text-sm font-bold text-emerald-200">
              Innings {item.innings} AI Wrap
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed mb-2.5">{item.summary}</p>
          <ul className="space-y-1">
            {(item.highlights || []).map((hl, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                <span className="mt-1 h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span>{hl}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
