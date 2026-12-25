import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, ShieldAlert, Clock } from 'lucide-react';
import { api, ApiError } from '../api/client';

export default function FanChat({ matchId = 'demo', messages, user, onRequireAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [banner, setBanner] = useState(null); // { type: 'moderation' | 'ratelimit' | 'error', text }
  const [cooldownSec, setCooldownSec] = useState(0);
  const listEndRef = useRef(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = setInterval(() => {
      setCooldownSec((prev) => {
        if (prev <= 1) {
          setBanner((b) => (b?.type === 'ratelimit' ? null : b));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSec]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setBanner(null);

    try {
      await api.sendChat(matchId, trimmed);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setBanner({
            type: 'moderation',
            text: err.message || 'Message blocked by moderation. Keep banter friendly!',
          });
        } else if (err.status === 429) {
          const secs = Math.max(1, Math.ceil((err.data?.retryAfterMs || 5000) / 1000));
          setCooldownSec(secs);
          setBanner({
            type: 'ratelimit',
            text: `Slow down! Max 5 messages per 10 seconds.`,
          });
        } else {
          setBanner({ type: 'error', text: err.message });
        }
      } else {
        setBanner({ type: 'error', text: 'Could not send message' });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="flex flex-col rounded-xl border border-slate-800 bg-slate-900 shadow overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
          <MessageSquare className="h-4 w-4 text-emerald-400" />
          <span>Live Fan Chat</span>
        </h2>
        <span className="text-[11px] text-slate-400">Moderated • 5 msgs/10s</span>
      </div>

      {/* Messages area */}
      <div className="h-80 overflow-y-auto p-3.5 space-y-2.5 bg-slate-950/40">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center px-4">
            <MessageSquare className="h-7 w-7 text-slate-600 mb-2" />
            <p className="text-xs font-medium text-slate-400">
              No chat messages yet—start the banter!
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = user && msg.userId === user.id;
            return (
              <div
                key={msg.id}
                className={`rounded-lg px-3 py-2 text-xs ${
                  isMe
                    ? 'ml-6 bg-emerald-950/60 border border-emerald-500/30'
                    : 'mr-6 bg-slate-900 border border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className={`font-bold ${isMe ? 'text-emerald-300' : 'text-slate-300'}`}>
                    {msg.userName}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-slate-100 break-words">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Inline 422 / 429 error banners */}
      {banner && (
        <div
          role="alert"
          className={`flex items-center gap-2 px-4 py-2 text-xs font-medium border-t ${
            banner.type === 'moderation'
              ? 'bg-rose-950/60 text-rose-200 border-rose-500/40'
              : banner.type === 'ratelimit'
              ? 'bg-amber-950/60 text-amber-200 border-amber-500/40'
              : 'bg-slate-800 text-slate-200 border-slate-700'
          }`}
        >
          {banner.type === 'moderation' ? (
            <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0" />
          ) : (
            <Clock className="h-4 w-4 text-amber-400 shrink-0" />
          )}
          <span>
            {banner.text}
            {banner.type === 'ratelimit' && cooldownSec > 0 ? ` Retry in ${cooldownSec}s.` : ''}
          </span>
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-slate-800 p-3 bg-slate-900">
        <input
          type="text"
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Say something about the match...' : 'Sign in to join fan chat'}
          aria-label="Chat message"
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400/40"
        />
        <button
          type="submit"
          disabled={sending || cooldownSec > 0}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Send</span>
        </button>
      </form>
    </section>
  );
}
