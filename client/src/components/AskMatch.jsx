import React, { useState } from 'react';
import { Bot, Mic, MicOff, Send } from 'lucide-react';
import { api, ApiError } from '../api/client';

const QUICK_CHIPS = [
  'Who is the top scorer?',
  'Best bowler so far?',
  'Runs in last over?',
  'What is the current score?',
];

export default function AskMatch({ matchId = 'demo' }) {
  const [question, setQuestion] = useState('');
  const [qaList, setQaList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');

  const SpeechRecognition =
    typeof window !== 'undefined' &&
    (window.SpeechRecognition || window.webkitSpeechRecognition);

  async function submitQuestion(qText) {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError('');
    try {
      const res = await api.askMatch(matchId, trimmed);
      setQaList((prev) => [
        { id: Date.now(), question: trimmed, answer: res.answer },
        ...prev,
      ]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to ask match assistant');
    } finally {
      setLoading(false);
    }
  }

  function handleVoice() {
    if (!SpeechRecognition) {
      setError('Voice input is not supported in this browser.');
      return;
    }
    if (listening) return;

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setListening(true);
    setError('');

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (transcript) {
        setQuestion(transcript);
        submitQuestion(transcript);
      }
    };

    recognition.onerror = () => {
      setListening(false);
      setError('Could not capture voice input. Try typing your question.');
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognition.start();
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow space-y-3.5">
      <div>
        <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
          <Bot className="h-4 w-4 text-emerald-400" />
          <span>Ask the Match (Grounded AI)</span>
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Answers strictly from live database stats — zero hallucinations.
        </p>
      </div>

      {/* Quick chips */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={loading}
            onClick={() => submitQuestion(chip)}
            className="rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-emerald-500 hover:text-emerald-300 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Input + Voice Mic */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about batters, bowlers, overs, or score..."
          aria-label="Ask a question about the match"
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400/40"
        />

        {SpeechRecognition && (
          <button
            type="button"
            onClick={handleVoice}
            aria-label="Ask by voice"
            title="Voice Ask"
            className={`inline-flex items-center justify-center rounded-lg border p-2 transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
              listening
                ? 'border-rose-500 bg-rose-600/20 text-rose-300 animate-pulse'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
        )}

        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <Send className="h-3.5 w-3.5" />
          <span>{loading ? '...' : 'Ask'}</span>
        </button>
      </form>

      {error && (
        <p role="alert" className="text-xs text-rose-400">
          {error}
        </p>
      )}

      {/* Answers */}
      <div className="space-y-2.5">
        {loading && (
          <div className="animate-pulse rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="h-3 w-40 bg-slate-800 rounded mb-2" />
            <div className="h-3 w-64 bg-slate-800 rounded" />
          </div>
        )}

        {qaList.length === 0 && !loading ? (
          <div className="rounded-lg border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
            Tap a quick question above or use the mic to ask about live match stats.
          </div>
        ) : (
          qaList.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-1.5"
            >
              <p className="text-xs font-semibold text-emerald-300">Q: {item.question}</p>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{item.answer}</p>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
