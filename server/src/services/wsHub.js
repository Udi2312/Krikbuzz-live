import { WebSocket, WebSocketServer } from 'ws';
import { query } from '../config/db.js';
import { isRedisEnabled, publishMatchEvent, subscribeMatchEvents } from '../config/redis.js';

/**
 * Format a DB ball row into the exact API/WS ball DTO.
 */
export function formatBallDto(row) {
  const scorecard =
    typeof row.scorecard_snapshot === 'string'
      ? JSON.parse(row.scorecard_snapshot)
      : row.scorecard_snapshot;

  return {
    seq: Number(row.seq),
    matchId: row.match_id,
    innings: Number(row.innings),
    over: Number(row.over_num),
    ballInOver: Number(row.ball_in_over),
    isLegal: Boolean(row.is_legal),
    batter: row.batter,
    bowler: row.bowler,
    runsBat: Number(row.runs_bat),
    extrasType: row.extras_type ?? null,
    extrasRuns: Number(row.extras_runs),
    totalRuns: Number(row.total_runs),
    isWicket: Boolean(row.is_wicket),
    dismissalType: row.dismissal_type ?? null,
    commentary: row.commentary ?? null,
    scorecard: {
      runs: Number(scorecard.runs),
      wickets: Number(scorecard.wickets),
      overs: scorecard.overs,
      runRate: Number(scorecard.runRate),
    },
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
  };
}

class WsHub {
  constructor() {
    this.wss = null;
    this.rooms = new Map(); // matchId -> Set<socketMeta>
    this.redisSubscribed = false;
  }

  async attach(httpServer) {
    if (this.wss) return this.wss;

    this.wss = new WebSocketServer({ noServer: true });

    httpServer.on('upgrade', (request, socket, head) => {
      try {
        const url = new URL(request.url, 'http://localhost');
        if (url.pathname !== '/ws') {
          socket.destroy();
          return;
        }
        this.wss.handleUpgrade(request, socket, head, (ws) => {
          this.wss.emit('connection', ws, request);
        });
      } catch {
        socket.destroy();
      }
    });

    this.wss.on('connection', (ws, request) => {
      this.handleConnection(ws, request).catch((err) => {
        console.error('WS connection handler error:', err);
        try {
          ws.close(1011, 'Internal error');
        } catch {
          // ignore
        }
      });
    });

    if (!this.redisSubscribed) {
      this.redisSubscribed = await subscribeMatchEvents((matchId, event) => {
        this.fanOutLocal(matchId, event);
      });
    }

    return this.wss;
  }

  getRoom(matchId) {
    if (!this.rooms.has(matchId)) {
      this.rooms.set(matchId, new Set());
    }
    return this.rooms.get(matchId);
  }

  hasSubscribers(matchId) {
    const room = this.rooms.get(matchId);
    return Boolean(room && room.size > 0);
  }

  async handleConnection(ws, request) {
    const url = new URL(request.url, 'http://localhost');
    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceParam = url.searchParams.get('since');
    const hasSince = sinceParam !== null && sinceParam !== '' && !Number.isNaN(Number(sinceParam));
    const sinceSeq = hasSince ? Math.max(0, Math.trunc(Number(sinceParam))) : null;

    const clientMeta = {
      ws,
      matchId,
      state: hasSince ? 'REPLAYING' : 'LIVE',
      buffer: [],
      lastSentSeq: sinceSeq,
    };

    const room = this.getRoom(matchId);
    room.add(clientMeta);

    ws.on('close', () => {
      room.delete(clientMeta);
      if (room.size === 0) {
        this.rooms.delete(matchId);
      }
    });

    ws.on('error', () => {
      room.delete(clientMeta);
    });

    if (!hasSince) {
      return;
    }

    // Step 3: Query DB for missed balls strictly greater than sinceSeq
    const res = await query(
      `SELECT * FROM balls
       WHERE match_id = $1 AND seq > $2
       ORDER BY seq ASC`,
      [matchId, sinceSeq]
    );

    if (ws.readyState !== WebSocket.OPEN) {
      return;
    }

    // Step 4: Send replayed balls in strict ascending order
    for (const row of res.rows) {
      if (ws.readyState !== WebSocket.OPEN) return;
      const ballDto = formatBallDto(row);
      const event = { type: 'ball', ...ballDto };
      ws.send(JSON.stringify(event));
      clientMeta.lastSentSeq = ballDto.seq;
    }

    // Step 5: Flush buffered events received during async DB query
    const bufferedBalls = [];
    const bufferedOthers = [];
    for (const evt of clientMeta.buffer) {
      if (evt.type === 'ball') {
        bufferedBalls.push(evt);
      } else {
        bufferedOthers.push(evt);
      }
    }
    bufferedBalls.sort((a, b) => a.seq - b.seq);

    for (const ballEvt of bufferedBalls) {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (clientMeta.lastSentSeq === null || ballEvt.seq > clientMeta.lastSentSeq) {
        ws.send(JSON.stringify(ballEvt));
        clientMeta.lastSentSeq = ballEvt.seq;
      }
    }

    for (const otherEvt of bufferedOthers) {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify(otherEvt));
    }

    // Step 6: Transition to LIVE
    clientMeta.buffer = [];
    clientMeta.state = 'LIVE';
  }

  fanOutLocal(matchId, event) {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;

    const payload = JSON.stringify(event);
    for (const clientMeta of room) {
      const { ws } = clientMeta;
      if (ws.readyState !== WebSocket.OPEN) continue;

      if (event.type === 'match_reset') {
        clientMeta.lastSentSeq = 0;
        if (clientMeta.state === 'REPLAYING') {
          clientMeta.buffer = clientMeta.buffer.filter((e) => e.type !== 'ball');
          clientMeta.buffer.push(event);
          continue;
        }
        ws.send(payload);
        continue;
      }

      if (clientMeta.state === 'REPLAYING') {
        clientMeta.buffer.push(event);
        continue;
      }

      if (event.type === 'ball') {
        if (clientMeta.lastSentSeq !== null && event.seq <= clientMeta.lastSentSeq) {
          continue;
        }
        clientMeta.lastSentSeq = event.seq;
      }

      ws.send(payload);
    }
  }

  async broadcast(matchId, event) {
    if (isRedisEnabled()) {
      const published = await publishMatchEvent(matchId, event);
      if (published) return;
    }
    this.fanOutLocal(matchId, event);
  }

  async broadcastBall(matchId, ballDto) {
    await this.broadcast(matchId, { type: 'ball', ...ballDto });
  }

  async broadcastCommentary(matchId, seq, commentary) {
    await this.broadcast(matchId, { type: 'commentary', matchId, seq, commentary });
  }

  async broadcastChat(matchId, message) {
    await this.broadcast(matchId, { type: 'chat', matchId, message });
  }

  async broadcastLeaderboard(matchId, { overScored, overRuns, winningBucket }) {
    await this.broadcast(matchId, {
      type: 'leaderboard',
      matchId,
      overScored,
      overRuns,
      winningBucket,
    });
  }

  async broadcastInningsSummary(matchId, { innings, summary, highlights }) {
    await this.broadcast(matchId, {
      type: 'innings_summary',
      matchId,
      innings,
      summary,
      highlights,
    });
  }

  async broadcastMatchReset(matchId) {
    await this.broadcast(matchId, {
      type: 'match_reset',
      matchId,
      message: 'New match starting',
    });
  }

  async close() {
    if (this.wss) {
      for (const client of this.wss.clients) {
        try {
          client.close();
        } catch {
          // ignore
        }
      }
      await new Promise((resolve) => this.wss.close(() => resolve()));
      this.wss = null;
    }
    this.rooms.clear();
  }
}

export const wsHub = new WsHub();
