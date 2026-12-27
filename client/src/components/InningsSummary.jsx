import React from 'react';
import { Sparkles } from 'lucide-react';

export default function InningsSummary({ summaries }) {
  if (!summaries || summaries.length === 0) return null;

  return (
    <div className="space-y-3 mb-3.5">
      {summaries.map((item) => (
        <section
          key={item.innings}
          aria-label={`Innings ${item.innings} AI Summary`}
          className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 shadow-sm"
        >
          <div className="flex items-center gap-2 mb-1.5">
            <Sparkles className="h-4 w-4 text-[#009270] shrink-0" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#007a5e]">
              Innings {item.innings} AI Summary
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-slate-800 leading-relaxed mb-2">{item.summary}</p>
          <ul className="space-y-1">
            {(item.highlights || []).map((hl, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs text-slate-700">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#009270] shrink-0" />
                <span>{hl}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
