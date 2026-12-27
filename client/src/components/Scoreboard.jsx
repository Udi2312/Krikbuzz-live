import React from 'react';
import { Bell, BellOff, LogIn, LogOut, Wifi, WifiOff, RefreshCw } from 'lucide-react';

function formatBallBadge(ball) {
  if (ball.isWicket) return { label: 'W', cls: 'bg-red-600 text-white border-red-700' };
  if (ball.extrasType === 'wide') return { label: 'Wd', cls: 'bg-amber-100 text-amber-800 border-amber-300' };
  if (ball.extrasType === 'noball') return { label: 'Nb', cls: 'bg-amber-100 text-amber-800 border-amber-300' };
  if (ball.runsBat === 6) return { label: '6', cls: 'bg-purple-600 text-white border-purple-700' };
  if (ball.runsBat === 4) return { label: '4', cls: 'bg-[#009270] text-white border-[#007a5e]' };
  return { label: String(ball.runsBat), cls: 'bg-slate-100 text-slate-700 border-slate-300' };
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
    <header className="sticky top-0 z-30 shadow-sm">
      {/* Offline PWA Banner */}
      {showingCachedOffline && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Offline — showing cached score</span>
        </div>
      )}

      {/* Signature Cricbuzz Green Top Bar */}
      <div className="bg-[#009270] text-white">
        <div className="mx-auto max-w-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-white text-xs font-black tracking-tighter text-[#009270] shadow-sm shrink-0">
              kb
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="truncate text-sm font-extrabold tracking-tight text-white">
                  krikbuzz
                </h1>
                <span className="rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                  Live
                </span>
              </div>
              <p className="truncate text-[11px] text-emerald-50/90">
                {match?.title || 'India vs Australia — Live Demo'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Connection status pill */}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                connectionStatus === 'live'
                  ? 'bg-emerald-950/35 text-emerald-100'
                  : connectionStatus === 'reconnecting'
                  ? 'bg-amber-500/90 text-white'
                  : 'bg-red-600 text-white'
              }`}
            >
              {connectionStatus === 'live' && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 animate-pulse" />
              )}
              {connectionStatus === 'reconnecting' && <RefreshCw className="h-3 w-3 animate-spin" />}
              {connectionStatus === 'offline' && <Wifi className="h-3 w-3" />}
              <span>
                {connectionStatus === 'live'
                  ? 'Live'
                  : connectionStatus === 'reconnecting'
                  ? 'Syncing'
                  : 'Offline'}
              </span>
            </span>

            <button
              type="button"
              onClick={onToggleAlerts}
              aria-label={alertsEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
              title={
                !alertsSupported
                  ? 'Install PWA to Home Screen for wicket alerts'
                  : alertsEnabled
                  ? 'Wicket Alerts On'
                  : 'Wicket Alerts Off'
              }
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-white ${
                alertsEnabled
                  ? 'bg-white text-[#009270]'
                  : 'bg-[#007a5e] text-white hover:bg-[#006b52]'
              }`}
            >
              {alertsEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">Alerts</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1 rounded-md bg-[#007a5e] px-2 py-1 text-xs font-semibold text-white hover:bg-[#006b52] focus:outline-none focus:ring-2 focus:ring-white"
                title={`Signed in as ${user.name} (click to sign out)`}
              >
                <span className="max-w-[68px] truncate">{user.name}</span>
                <LogOut className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-bold text-[#009270] hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-white"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Crisp White Cricbuzz Scorecard Strip */}
      <div className="bg-white border-b border-slate-200">
        <div className="mx-auto max-w-2xl px-3.5 py-3">
          {isLoading && !match ? (
            <div className="animate-pulse space-y-2">
              <div className="h-7 w-44 rounded bg-slate-200" />
              <div className="h-4 w-60 rounded bg-slate-200" />
            </div>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <div aria-live="polite" className="flex items-baseline gap-2">
                  <span className="text-sm font-extrabold uppercase tracking-wide text-[#009270]">
                    {battingTeam}
                  </span>
                  <span className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 tabular-nums">
                    {runs}-{wickets}
                  </span>
                  <span className="text-sm font-semibold text-slate-500 tabular-nums">
                    ({overs})
                  </span>
                </div>

                <div className="text-right">
                  <div className="text-xs font-bold text-slate-700 tabular-nums">
                    CRR: <span className="text-slate-900">{Number(runRate).toFixed(2)}</span>
                  </div>
                  <div className="text-[11px] font-medium text-slate-500">
                    Inn {match?.innings ?? 1} vs {bowlingTeam}
                    {match?.target ? (
                      <span className="ml-1 font-bold text-red-600">• Target {match.target}</span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Striker / Bowler + Recent Balls */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="text-xs text-slate-600 truncate">
                  {latestBall ? (
                    <div className="flex items-center gap-2 truncate">
                      <span className="truncate">
                        <strong className="text-slate-900">{latestBall.batter}*</strong>
                      </span>
                      <span className="text-slate-300">|</span>
                      <span className="truncate">
                        Bowl: <strong className="text-slate-800">{latestBall.bowler}</strong>
                      </span>
                    </div>
                  ) : (
                    <span className="text-slate-400">Waiting for first delivery...</span>
                  )}
                </div>

                <div className="flex items-center gap-1" aria-label="Last 6 balls">
                  <span className="text-[10px] font-bold uppercase text-slate-400 mr-0.5">
                    Recent
                  </span>
                  {lastSix.map((b) => {
                    const badge = formatBallBadge(b);
                    return (
                      <span
                        key={b.seq}
                        className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-full border px-1 text-[11px] font-extrabold tabular-nums ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
