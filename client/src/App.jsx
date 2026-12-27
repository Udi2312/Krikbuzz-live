import React, { useCallback, useRef, useState } from 'react';
import { Radio, Target, MessageSquare, Bot, X } from 'lucide-react';
import { useAuth } from './hooks/useAuth';
import { useMatchSocket } from './hooks/useMatchSocket';
import { useNotifications } from './hooks/useNotifications';
import Scoreboard from './components/Scoreboard';
import BallFeed from './components/BallFeed';
import PredictionPanel from './components/PredictionPanel';
import Leaderboard from './components/Leaderboard';
import FanChat from './components/FanChat';
import AskMatch from './components/AskMatch';
import { ApiError } from './api/client';

const TABS = [
  { id: 'feed', label: 'Commentary', icon: Radio },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'chat', label: 'Fan Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Bot },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('feed');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [authError, setAuthError] = useState('');
  const [toast, setToast] = useState(null);

  const showToast = useCallback((nextToast) => {
    setToast(nextToast);
    setTimeout(() => {
      setToast((current) => (current === nextToast ? null : current));
    }, 4500);
  }, []);

  const handleInAppWicketAlert = useCallback(
    (msg) => {
      showToast({ type: 'error', text: msg });
    },
    [showToast]
  );

  const tabRefs = useRef([]);
  const { user, authLoading, login, signup, logout } = useAuth();
  const { isSupported, enabled, toggleAlerts, notifyWicket } = useNotifications({
    onInAppAlert: handleInAppWicketAlert,
  });

  const handleWicket = useCallback(
    (ball) => {
      notifyWicket(ball);
    },
    [notifyWicket]
  );

  const {
    match,
    balls,
    chatMessages,
    leaderboard,
    summaries,
    lastLeaderboardEvent,
    connectionStatus,
    isLoadingInitial,
    showingCachedOffline,
  } = useMatchSocket('demo', { onWicket: handleWicket });

  const handleToggleAlerts = useCallback(async () => {
    const res = await toggleAlerts();
    if (res?.message) {
      showToast({ type: 'success', text: res.message });
    }
  }, [toggleAlerts, showToast]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    try {
      if (authMode === 'login') {
        await login(email, password);
      } else {
        await signup(email, password, name);
      }
      setAuthModalOpen(false);
      setEmail('');
      setPassword('');
      setName('');
      showToast({ type: 'success', text: 'Signed in! Ready to predict & chat.' });
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Authentication failed');
    }
  }

  function handleTabKeyDown(e, index) {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = (index + 1) % TABS.length;
      setActiveTab(TABS[next].id);
      tabRefs.current[next]?.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = (index - 1 + TABS.length) % TABS.length;
      setActiveTab(TABS[prev].id);
      tabRefs.current[prev]?.focus();
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-20 sm:pb-8">
      <Scoreboard
        match={match}
        balls={balls}
        connectionStatus={connectionStatus}
        showingCachedOffline={showingCachedOffline}
        isLoading={isLoadingInitial}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={logout}
        alertsEnabled={enabled}
        alertsSupported={isSupported}
        onToggleAlerts={handleToggleAlerts}
      />

      {toast && (
        <div className="mx-auto max-w-2xl px-3.5 mt-3">
          <div
            role="status"
            className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-sm ${
              toast.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-emerald-200 bg-emerald-50 text-[#007a5e]'
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss message"
              className="rounded p-0.5 hover:bg-black/5 focus:outline-none focus:ring-2 focus:ring-[#009270]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Desktop Cricbuzz Underline Tab Bar */}
      <div className="mx-auto max-w-2xl px-3.5 pt-3">
        <div
          role="tablist"
          aria-label="Match sections"
          className="hidden sm:grid grid-cols-4 rounded-xl bg-white border border-slate-200 p-1 shadow-sm mb-3.5"
        >
          {TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => (tabRefs.current[idx] = el)}
                role="tab"
                type="button"
                id={`tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition focus:outline-none focus:ring-2 focus:ring-[#009270] ${
                  selected
                    ? 'bg-[#009270] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <main>
          {activeTab === 'feed' && (
            <div role="tabpanel" id="panel-feed" aria-labelledby="tab-feed">
              <BallFeed balls={balls} summaries={summaries} isLoading={isLoadingInitial} />
            </div>
          )}

          {activeTab === 'predict' && (
            <div role="tabpanel" id="panel-predict" aria-labelledby="tab-predict" className="space-y-3.5">
              <PredictionPanel
                matchId="demo"
                match={match}
                user={user}
                onRequireAuth={() => setAuthModalOpen(true)}
                lastLeaderboardEvent={lastLeaderboardEvent}
                onToast={showToast}
              />
              <Leaderboard
                leaderboard={leaderboard}
                isLoading={isLoadingInitial}
                currentUserId={user?.id}
              />
            </div>
          )}

          {activeTab === 'chat' && (
            <div role="tabpanel" id="panel-chat" aria-labelledby="tab-chat">
              <FanChat
                matchId="demo"
                messages={chatMessages}
                user={user}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            </div>
          )}

          {activeTab === 'ask' && (
            <div role="tabpanel" id="panel-ask" aria-labelledby="tab-ask">
              <AskMatch matchId="demo" />
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile match navigation"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md sm:hidden shadow-[0_-2px_10px_rgba(0,0,0,0.05)]"
      >
        <div role="tablist" aria-label="Mobile match tabs" className="grid grid-cols-4">
          {TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-bold focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#009270] ${
                  selected ? 'text-[#009270] border-t-2 border-[#009270]' : 'text-slate-500'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Auth Modal */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={authMode === 'login' ? 'Sign in' : 'Create account'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-extrabold text-slate-900">
                {authMode === 'login' ? 'Sign in to Krikbuzz' : 'Join Krikbuzz Live'}
              </h2>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#009270]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {authMode === 'signup' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Display Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aarav"
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#009270] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#009270]/30"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="fan@example.com"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#009270] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#009270]/30"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#009270] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#009270]/30"
                />
              </div>

              {authError && (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-lg bg-[#009270] py-2.5 text-xs font-bold text-white hover:bg-[#007a5e] disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#009270]"
              >
                {authLoading
                  ? 'Please wait...'
                  : authMode === 'login'
                  ? 'Sign In'
                  : 'Create Fan Account'}
              </button>
            </form>

            <div className="mt-4 text-center text-xs text-slate-500">
              {authMode === 'login' ? (
                <>
                  New here?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signup');
                      setAuthError('');
                    }}
                    className="font-bold text-[#009270] hover:underline"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setAuthError('');
                    }}
                    className="font-bold text-[#009270] hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
