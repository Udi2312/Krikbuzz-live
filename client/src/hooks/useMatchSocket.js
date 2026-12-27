import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

const CACHE_KEY = 'krikbuzz_offline_cache_demo';

function loadOfflineCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveOfflineCache(match, balls) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        match,
        balls: balls.slice(-20),
        savedAt: Date.now(),
      })
    );
  } catch {
    // ignore quota errors
  }
}

export function useMatchSocket(matchId = 'demo', { onWicket } = {}) {
  const [match, setMatch] = useState(() => loadOfflineCache()?.match || null);
  const [balls, setBalls] = useState(() => loadOfflineCache()?.balls || []);
  const [chatMessages, setChatMessages] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [lastLeaderboardEvent, setLastLeaderboardEvent] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState('reconnecting'); // 'live' | 'reconnecting' | 'offline'
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [showingCachedOffline, setShowingCachedOffline] = useState(!navigator.onLine);

  const lastSeqRef = useRef(0);
  const wsRef = useRef(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const onWicketRef = useRef(onWicket);
  onWicketRef.current = onWicket;

  const refreshLeaderboard = useCallback(async () => {
    try {
      const res = await api.getLeaderboard(matchId);
      setLeaderboard(res.leaderboard || []);
    } catch {
      // ignore when offline
    }
  }, [matchId]);

  // Initial HTTP hydration
  useEffect(() => {
    let active = true;
    async function hydrate() {
      setIsLoadingInitial(true);
      try {
        const [matchesRes, ballsRes, chatRes, lbRes] = await Promise.all([
          api.getMatches(),
          api.getBalls(matchId, 0),
          api.getChat(matchId),
          api.getLeaderboard(matchId),
        ]);

        if (!active) return;

        const targetMatch = (matchesRes.matches || []).find((m) => m.id === matchId) || null;
        const loadedBalls = ballsRes.balls || [];
        const maxSeq = loadedBalls.reduce((max, b) => Math.max(max, b.seq), 0);
        lastSeqRef.current = Math.max(maxSeq, targetMatch?.latestSeq || 0);

        setMatch(targetMatch);
        setBalls(loadedBalls);
        setChatMessages(chatRes.messages || []);
        setLeaderboard(lbRes.leaderboard || []);
        setSummaries(targetMatch?.summaries || []);
        setShowingCachedOffline(false);

        if (targetMatch) {
          saveOfflineCache(targetMatch, loadedBalls);
        }
      } catch {
        if (!active) return;
        const cached = loadOfflineCache();
        if (cached) {
          setMatch(cached.match);
          setBalls(cached.balls || []);
          setShowingCachedOffline(true);
        }
        setConnectionStatus('offline');
      } finally {
        if (active) setIsLoadingInitial(false);
      }
    }

    hydrate();
    return () => {
      active = false;
    };
  }, [matchId]);

  // WebSocket lifecycle with exponential backoff + ?since=<lastSeq> replay,
  // plus automatic HTTP polling fallback when WS is unavailable (e.g. Vercel serverless)
  useEffect(() => {
    let unmounted = false;
    let pollTimer = null;

    async function pollHttp() {
      if (unmounted || !navigator.onLine) return;
      try {
        const [matchesRes, ballsRes, chatRes, lbRes] = await Promise.all([
          api.getMatches(),
          api.getBalls(matchId, lastSeqRef.current),
          api.getChat(matchId),
          api.getLeaderboard(matchId),
        ]);
        if (unmounted) return;

        const targetMatch = (matchesRes.matches || []).find((m) => m.id === matchId) || null;
        const newBalls = ballsRes.balls || [];

        if (targetMatch) {
          // Detect match reset on server (latestSeq dropped below our lastSeqRef)
          if (targetMatch.latestSeq < lastSeqRef.current) {
            lastSeqRef.current = 0;
            const freshBallsRes = await api.getBalls(matchId, 0);
            const freshBalls = freshBallsRes.balls || [];
            lastSeqRef.current = freshBalls.reduce((m, b) => Math.max(m, b.seq), 0);
            setBalls(freshBalls);
            setSummaries(targetMatch.summaries || []);
            saveOfflineCache(targetMatch, freshBalls);
          } else if (newBalls.length > 0) {
            lastSeqRef.current = Math.max(lastSeqRef.current, ...newBalls.map((b) => b.seq));
            setBalls((prev) => {
              const existingSeqs = new Set(prev.map((b) => b.seq));
              const merged = [...prev, ...newBalls.filter((b) => !existingSeqs.has(b.seq))].sort(
                (a, b) => a.seq - b.seq
              );
              saveOfflineCache(targetMatch, merged);
              return merged;
            });
            const latestNew = newBalls[newBalls.length - 1];
            if (latestNew?.isWicket && onWicketRef.current) {
              onWicketRef.current(latestNew);
            }
          }
          setMatch(targetMatch);
          setSummaries(targetMatch.summaries || []);
        }

        setChatMessages(chatRes.messages || []);
        setLeaderboard(lbRes.leaderboard || []);
        setConnectionStatus('live');
        setShowingCachedOffline(false);
      } catch {
        if (!unmounted && !navigator.onLine) {
          setConnectionStatus('offline');
          setShowingCachedOffline(true);
        }
      }
    }

    function startHttpPolling() {
      if (pollTimer || unmounted) return;
      pollHttp();
      pollTimer = setInterval(pollHttp, 3000);
    }

    function stopHttpPolling() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    function connect() {
      if (unmounted) return;
      if (!navigator.onLine) {
        setConnectionStatus('offline');
        setShowingCachedOffline(true);
        return;
      }

      setConnectionStatus('reconnecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const sinceParam = lastSeqRef.current > 0 ? `&since=${lastSeqRef.current}` : '&since=0';
      const wsUrl = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}${sinceParam}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        reconnectAttemptRef.current = 0;
        stopHttpPolling();
        setConnectionStatus('live');
        setShowingCachedOffline(false);
      };

      ws.onmessage = (evt) => {
        if (unmounted) return;
        try {
          const data = JSON.parse(evt.data);

          if (data.type === 'ball') {
            lastSeqRef.current = data.seq === 1 ? 1 : Math.max(lastSeqRef.current, data.seq);
            setBalls((prev) => {
              const isFreshMatch = data.seq === 1 && prev.some((b) => b.seq > 1);
              if (!isFreshMatch && prev.some((b) => b.seq === data.seq)) return prev;
              const next = isFreshMatch ? [data] : [...prev, data].sort((a, b) => a.seq - b.seq);
              setMatch((prevMatch) => {
                if (!prevMatch) return prevMatch;
                const inningsChanged = data.innings !== prevMatch.innings;
                const updatedMatch = {
                  ...prevMatch,
                  status: 'live',
                  innings: data.innings,
                  latestSeq: data.seq,
                  currentStartedOver:
                    isFreshMatch || inningsChanged
                      ? data.over
                      : Math.max(prevMatch.currentStartedOver || 0, data.over),
                  target: data.innings === 1 ? null : prevMatch.target,
                  scorecard: {
                    ...prevMatch.scorecard,
                    runs: data.scorecard.runs,
                    wickets: data.scorecard.wickets,
                    overs: data.scorecard.overs,
                    runRate: data.scorecard.runRate,
                    currentOver: data.over,
                  },
                };
                saveOfflineCache(updatedMatch, next);
                return updatedMatch;
              });
              return next;
            });

            if (data.isWicket && onWicketRef.current) {
              onWicketRef.current(data);
            }
          } else if (data.type === 'commentary') {
            setBalls((prev) =>
              prev.map((b) => (b.seq === data.seq ? { ...b, commentary: data.commentary } : b))
            );
          } else if (data.type === 'chat') {
            setChatMessages((prev) => {
              if (prev.some((m) => m.id === data.message.id)) return prev;
              return [...prev, data.message].slice(-100);
            });
          } else if (data.type === 'leaderboard') {
            setLastLeaderboardEvent(data);
            refreshLeaderboard();
          } else if (data.type === 'innings_summary') {
            setSummaries((prev) => {
              const filtered = prev.filter((s) => s.innings !== data.innings);
              return [...filtered, { innings: data.innings, summary: data.summary, highlights: data.highlights }].sort(
                (a, b) => a.innings - b.innings
              );
            });
            api
              .getMatches()
              .then((res) => {
                const target = (res.matches || []).find((m) => m.id === matchId);
                if (target) setMatch(target);
              })
              .catch(() => {});
          } else if (data.type === 'match_reset') {
            lastSeqRef.current = 0;
            setBalls([]);
            setSummaries([]);
            setLeaderboard([]);
            setLastLeaderboardEvent(null);
            setMatch((prevMatch) => {
              if (!prevMatch) return prevMatch;
              const resetState = {
                ...prevMatch,
                status: 'live',
                innings: 1,
                latestSeq: 0,
                currentStartedOver: 0,
                target: null,
                scorecard: {
                  runs: 0,
                  wickets: 0,
                  legalBalls: 0,
                  overs: '0.0',
                  runRate: 0,
                  currentOver: 1,
                },
              };
              saveOfflineCache(resetState, []);
              return resetState;
            });
            api
              .getMatches()
              .then((res) => {
                const target = (res.matches || []).find((m) => m.id === matchId);
                if (target) {
                  setMatch(target);
                  saveOfflineCache(target, []);
                }
              })
              .catch(() => {});
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        if (!navigator.onLine) {
          setConnectionStatus('offline');
          return;
        }
        reconnectAttemptRef.current += 1;
        if (reconnectAttemptRef.current >= 2) {
          // WebSocket endpoint unavailable (e.g. serverless deployment) -> use HTTP live polling
          startHttpPolling();
          return;
        }
        setConnectionStatus('reconnecting');
        const delay = Math.min(10000, 1000 * Math.pow(1.6, reconnectAttemptRef.current));
        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    const handleOnline = () => {
      setShowingCachedOffline(false);
      if (wsRef.current?.readyState !== WebSocket.OPEN) {
        clearTimeout(reconnectTimerRef.current);
        connect();
      }
    };

    const handleOffline = () => {
      setConnectionStatus('offline');
      setShowingCachedOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      unmounted = true;
      stopHttpPolling();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [matchId, refreshLeaderboard]);

  return {
    match,
    balls,
    chatMessages,
    leaderboard,
    summaries,
    lastLeaderboardEvent,
    connectionStatus,
    isLoadingInitial,
    showingCachedOffline,
    refreshLeaderboard,
  };
}
