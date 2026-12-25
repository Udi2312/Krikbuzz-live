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
  { id: 'feed', label: 'Live Feed', icon: Radio },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'chat', label: 'Fan Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Bot },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('feed');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [authError, setAuthError] = useState('');
  const [toast, setToast] = useState(null);

  const tabRefs = useRef([]);
  const { user, authLoading, login, signup, logout } = useAuth();
  const { isSupported, enabled, toggleAlerts, notifyWicket } = useNotifications();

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

  const showToast = useCallback((nextToast) => {
    setToast(nextToast);
    setTimeout(() => {
      setToast((current) => (current === nextToast ? null : current));
    }, 4000);
  }, []);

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
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20 sm:pb-8">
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
        onToggleAlerts={toggleAlerts}
      />

      {/* Toast notification */}
      {toast && (
        <div className="mx-auto max-w-2xl px-4 mt-3">
          <div
            role="status"
            className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
              toast.type === 'error'
                ? 'border-rose-500/40 bg-rose-950/70 text-rose-200'
                : 'border-emerald-500/40 bg-emerald-950/70 text-emerald-200'
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss message"
              className="rounded p-0.5 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Desktop / Top Tab Bar */}
      <div className="mx-auto max-w-2xl px-4 pt-3">
        <div
          role="tablist"
          aria-label="Match sections"
          className="hidden sm:grid grid-cols-4 gap-1.5 rounded-xl bg-slate-900 p-1 border border-slate-800 mb-4"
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
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                  selected
                    ? 'bg-emerald-600 text-white shadow'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Main Content */}
        <main>
          {activeTab === 'feed' && (
            <div role="tabpanel" id="panel-feed" aria-labelledby="tab-feed">
              <BallFeed balls={balls} summaries={summaries} isLoading={isLoadingInitial} />
            </div>
          )}

          {activeTab === 'predict' && (
            <div role="tabpanel" id="panel-predict" aria-labelledby="tab-predict" className="space-y-4">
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
        className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur-md sm:hidden"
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
                className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium focus:outline-none focus:ring-2 focus:ring-inset focus:ring-emerald-400 ${
                  selected ? 'text-emerald-400' : 'text-slate-400'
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white">
                {authMode === 'login' ? 'Sign in to Krikbuzz' : 'Join Krikbuzz Live'}
              </h2>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {authMode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Display Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aarav"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400/40"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="fan@example.com"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400/40"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400/40"
                />
              </div>

              {authError && (
                <p role="alert" className="text-xs text-rose-400">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-lg bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                {authLoading
                  ? 'Please wait...'
                  : authMode === 'login'
                  ? 'Sign In'
                  : 'Create Fan Account'}
              </button>
            </form>

            <div className="mt-4 text-center text-xs text-slate-400">
              {authMode === 'login' ? (
                <>
                  New here?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signup');
                      setAuthError('');
                    }}
                    className="font-semibold text-emerald-400 hover:underline"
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
                    className="font-semibold text-emerald-400 hover:underline"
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
