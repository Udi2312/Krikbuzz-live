import React from 'react';
import { Bell, BellOff, LogIn, LogOut, Wifi, WifiOff, RefreshCw } from 'lucide-react';

function formatBallBadge(ball) {
  if (ball.isWicket) return { label: 'W', cls: 'bg-rose-600 text-white border-rose-400' };
  if (ball.extrasType === 'wide') return { label: 'Wd', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
  if (ball.extrasType === 'noball') return { label: 'Nb', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
  if (ball.runsBat === 6) return { label: '6', cls: 'bg-purple-600 text-white border-purple-400' };
  if (ball.runsBat === 4) return { label: '4', cls: 'bg-emerald-600 text-white border-emerald-400' };
  return { label: String(ball.runsBat), cls: 'bg-slate-800 text-slate-200 border-slate-700' };
}

export default function Scoreboard({
  match,
  balls,
  connectionStatus,
  showingCachedOffline,
  isLoading,
  user,
  onOpenAuth,
  onLogout,
  alertsEnabled,
  alertsSupported,
  onToggleAlerts,
}) {
  const latestBall = balls[balls.length - 1] || null;
  const lastSix = balls.slice(-6);
  const battingTeam = match ? (match.innings === 1 ? match.teamA : match.teamB) : 'IND';
  const bowlingTeam = match ? (match.innings === 1 ? match.teamB : match.teamA) : 'AUS';
  const runs = match?.scorecard?.runs ?? 0;
  const wickets = match?.scorecard?.wickets ?? 0;
  const overs = match?.scorecard?.overs ?? '0.0';
  const runRate = match?.scorecard?.runRate ?? 0;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/95 backdrop-blur-md">
      {showingCachedOffline && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-300 border-b border-amber-500/30"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Offline — showing cached score</span>
        </div>
      )}

      <div className="mx-auto max-w-2xl px-4 py-3">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-xs font-extrabold tracking-tight text-white shadow">
              KB
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-white">Krikbuzz Live</h1>
              <p className="truncate text-[11px] text-slate-400">
                {match?.title || 'India vs Australia — Live Demo'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Connection status pill */}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                connectionStatus === 'live'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : connectionStatus === 'reconnecting'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
              }`}
            >
              {connectionStatus === 'live' && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />}
              {connectionStatus === 'reconnecting' && <RefreshCw className="h-3 w-3 animate-spin" />}
              {connectionStatus === 'offline' && <Wifi className="h-3 w-3" />}
              <span>
                {connectionStatus === 'live'
                  ? 'Live'
                  : connectionStatus === 'reconnecting'
                  ? 'Reconnecting...'
                  : 'Offline'}
              </span>
            </span>

            {alertsSupported && (
              <button
                type="button"
                onClick={onToggleAlerts}
                aria-label={alertsEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
                title={alertsEnabled ? 'Wicket Alerts On' : 'Wicket Alerts Off'}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium border transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                  alertsEnabled
                    ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                {alertsEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">Wickets</span>
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 border border-slate-700 hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                title={`Signed in as ${user.name}`}
              >
                <span className="max-w-[70px] truncate">{user.name}</span>
                <LogOut className="h-3.5 w-3.5 text-slate-400" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>

        {/* Main Score Card */}
        {isLoading && !match ? (
          <div className="animate-pulse rounded-xl bg-slate-900/90 p-3 border border-slate-800">
            <div className="h-7 w-40 rounded bg-slate-800 mb-2" />
            <div className="h-4 w-56 rounded bg-slate-800" />
          </div>
        ) : (
          <div className="rounded-xl bg-gradient-to-br from-slate-900 to-slate-900/70 p-3 border border-slate-800 shadow-lg">
            <div className="flex items-baseline justify-between gap-3">
              <div aria-live="polite" className="flex items-baseline gap-2.5">
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-xs font-bold text-emerald-300 border border-emerald-500/30">
                  {battingTeam}
                </span>
                <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white tabular-nums">
                  {runs}/{wickets}
                </span>
                <span className="text-sm font-medium text-slate-300 tabular-nums">
                  ({overs} ov)
                </span>
              </div>

              <div className="text-right">
                <div className="text-xs font-semibold text-slate-300 tabular-nums">
                  CRR <span className="text-white">{Number(runRate).toFixed(2)}</span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Inn {match?.innings ?? 1} vs {bowlingTeam}
                  {match?.target ? ` • Target ${match.target}` : ''}
                </div>
              </div>
            </div>

            {/* Active batter / bowler + last 6 balls */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
              <div className="text-[11px] text-slate-300 truncate">
                {latestBall ? (
                  <>
                    <span className="text-slate-400">Bat:</span>{' '}
                    <span className="font-semibold text-white">{latestBall.batter}</span>
                    <span className="mx-1.5 text-slate-600">•</span>
                    <span className="text-slate-400">Bowl:</span>{' '}
                    <span className="font-semibold text-white">{latestBall.bowler}</span>
                  </>
                ) : (
                  <span className="text-slate-400">Waiting for first delivery...</span>
                )}
              </div>

              <div className="flex items-center gap-1" aria-label="Last 6 balls">
                {lastSix.map((b) => {
                  const badge = formatBallBadge(b);
                  return (
                    <span
                      key={b.seq}
                      className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-full border px-1 text-[11px] font-bold tabular-nums ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
