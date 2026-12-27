# Krikbuzz Live — System Architecture

Krikbuzz Live is a real-time, mobile-first cricket match centre engineered for concurrent fan traffic, zero-loss WebSocket reconnects, deterministic cricket math, and grounded AI features.

## 1. High-Level System Topology

```
                     ┌───────────────────────────────┐
                     │        Client (React PWA)     │
                     │  • Workbox SW + localStorage  │
                     │  • WS auto-reconnect (?since) │
                     └──────────────┬────────────────┘
                                    │ HTTP (/api/*) & WS (/ws)
                     ┌──────────────▼────────────────┐
                     │    Nginx Reverse Proxy        │
                     │  ip_hash + WS Upgrade headers │
                     └──────┬────────────────┬───────┘
                            │                │
              ┌─────────────▼──┐          ┌──▼─────────────┐
              │     api-1      │          │     api-2      │
              │ Simulator: ON  │          │ Simulator: OFF │
              └──┬──────────┬──┘          └──┬──────────┬──┘
                 │          │                │          │
        ┌────────▼───┐    ┌─▼────────────────▼─┐    ┌───▼────────┐
        │ PostgreSQL │    │   Redis Pub/Sub    │    │  Gemini /  │
        │  (Neon /   │    │ krikbuzz:match:*   │    │  Groq LLM  │
        │  PGlite)   │    │ + Rate Limit ZSET  │    │  Adapter   │
        └────────────┘    └────────────────────┘    └────────────┘
```

### Component Responsibilities
- **Frontend (`client/`)**: React 18 + Vite + Tailwind CSS + `vite-plugin-pwa`. Connects to `/ws?matchId=<id>&since=<seq>` with exponential backoff, caches the latest scorecard and last 20 balls in `localStorage`, and caches `/api/matches` via Workbox `NetworkFirst` for offline PWA support.
- **API & WebSocket Nodes (`server/`)**: Express REST API + native `ws` WebSocket server. Stateless Bearer JWT authentication (`bcryptjs` + `jsonwebtoken`) with server-side `fan` / `admin` role enforcement.
- **Database (`PostgreSQL`)**: Source of truth for users, matches, deliveries, predictions, chat messages, and innings summaries. Falls back to in-process `@electric-sql/pglite` during isolated tests or when `DATABASE_URL` is unset.
- **Cache & Pub/Sub (`Redis / Upstash`)**: Fan-out across horizontal API instances via `krikbuzz:match:<matchId>` Pub/Sub channels and sliding-window chat rate limiting (`5` messages per `10` seconds per user). Falls back to an in-memory `Map` when `REDIS_URL` is unset.

---

## 2. Always-Live Ball Simulator & Event Pipeline

`server/src/services/simulator.js` drives the `demo` match on a configurable interval (`SIM_INTERVAL_MS`, default `3000ms`), looping cleanly across 5-over, 2-innings matches:

1. **Atomic Sequence Allocation**: Inside a PostgreSQL transaction (`BEGIN ... COMMIT`), the simulator locks the `matches` row with `SELECT ... FOR UPDATE`, increments `current_seq`, computes legal/extra delivery state via pure functions in `services/cricket.js`, inserts the ball into `balls`, and updates `matches`.
2. **Immediate Fan-Out**: Immediately after `COMMIT`, `wsHub.broadcastBall(matchId, ballDto)` serializes the event once and fans it out to all connected sockets (or publishes to Redis `krikbuzz:match:<matchId>` so all API instances fan out locally).
3. **Non-Blocking AI Commentary**: `ai.generateBallCommentary` runs fire-and-forget after broadcast. Once resolved, it updates `balls.commentary` in PostgreSQL and emits `{ type: "commentary", seq, commentary }`.
4. **End-of-Over Scoring**: On the 6th legal ball of an over (`ballInOver === 6 && isLegal`), `predictions.scoreOverPredictions` awards `10` (exact), `3` (adjacent), or `0` (miss) points and broadcasts `{ type: "leaderboard", ... }`.
5. **End-of-Innings & Match Loop**: At the end of each innings, `ai.generateInningsSummary` persists a 2-sentence summary + 3 highlights to `innings_summaries` and broadcasts `innings_summary`. After Innings 2 completes, a 6-second pause precedes `resetMatch`, which clears match state and broadcasts `match_reset` (resetting client and server `lastSentSeq` trackers so the next match streams seamlessly without a page reload).

---

## 3. Zero-Loss WebSocket Reconnect State Machine

Implemented in `server/src/services/wsHub.js` to guarantee zero gaps and zero duplicates when clients connect with `/ws?matchId=<id>&since=<seq>`:

1. **Attach in `REPLAYING` State**: Socket joins `room[matchId]` with `state = 'REPLAYING'`, `buffer = []`, and `lastSentSeq = since`.
2. **Buffer Concurrent Live Events**: Any live `ball` or match event broadcast while the socket is `REPLAYING` is pushed into `socket.buffer` rather than written directly.
3. **Stream Missed Balls from DB**: Queries `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`, sends each row in order, and updates `socket.lastSentSeq = row.seq`.
4. **Deduplicate & Flush Buffer**: Sorts buffered `ball` events by `seq ASC`, sends only those with `item.seq > socket.lastSentSeq` (eliminating any overlap between the DB snapshot and live broadcasts), flushes non-ball events, and clears `socket.buffer`.
5. **Transition to `LIVE`**: Sets `socket.state = 'LIVE'`. Subsequent broadcasts pre-serialize `JSON.stringify(event)` once per room and write directly to open sockets.
6. **Match Reset Handling**: On `match_reset`, `clientMeta.lastSentSeq` resets to `0` so the next match's `seq = 1` delivery is never filtered out as stale.

---

## 4. Database Schema & Constraints

Defined in `server/db/schema.sql` and applied idempotently on startup:

- `users`: `id (UUID PK)`, `email (UNIQUE)`, `password_hash`, `name`, `role ('fan' | 'admin')`.
- `matches`: `id (TEXT PK)`, `title`, `team_a`, `team_b`, `max_overs`, `status ('live' | 'completed')`, `current_innings`, `current_seq`.
- `balls`: `id (BIGSERIAL PK)`, `match_id`, `seq`, `innings`, `over_num`, `ball_in_over`, `is_legal`, `batter`, `bowler`, `runs_bat`, `extras_type ('wide' | 'noball')`, `extras_runs`, `total_runs`, `is_wicket`, `dismissal_type`, `commentary`, `scorecard_snapshot (JSONB)`, with `UNIQUE (match_id, seq)`.
- `predictions`: `id (UUID PK)`, `match_id`, `user_id`, `innings`, `over_num`, `bucket ('0-5' | '6-10' | '11+')`, `points_awarded`, with `UNIQUE (match_id, user_id, innings, over_num)`.
- `chat_messages`: `id (UUID PK)`, `match_id`, `user_id`, `user_name`, `text`, `created_at`.
- `innings_summaries`: `id (UUID PK)`, `match_id`, `innings`, `summary`, `highlights (JSONB)`, with `UNIQUE (match_id, innings)`.

---

## 5. Grounded AI, Moderation & Quota Pacing

Implemented in `server/src/services/stats.js` and `server/src/services/ai.js` with support for `gemini`, `groq`, and deterministic `mock` fallback:

- **Ask the Match (Zero Hallucination)**: `computeMatchFacts(matchId)` deterministically aggregates innings scorecards, batter stats (excluding wides from balls faced), bowler economies, over-by-over totals, and fall of wickets from PostgreSQL. The LLM runs at `temperature: 0` with a strict system prompt forbidding invented facts and returning `"I cannot answer that from the current match data."` for out-of-scope questions.
- **Synchronous Chat Moderation**: `POST /api/matches/:id/chat` runs a fast profanity/slur regex pre-filter plus optional LLM classification before persisting or broadcasting, returning `HTTP 422` for blocked messages without consuming the user's rate-limit quota.
- **Quota & Latency Protection**:
  - Ball commentary is only sent to the LLM when at least one WebSocket client is connected (`wsHub.hasSubscribers(matchId)`), paced on routine deliveries, and routed to `gemini-flash-lite-latest`.
  - Gemini requests set `thinkingConfig: { thinkingBudget: 0 }` and `maxOutputTokens: 256` to minimize output token consumption and latency, with `gemini-3-flash-preview` used for `Ask the Match`.

---

## 6. Scaling Strategy (100,000+ Concurrent Fans)

At 100,000+ concurrent connections, single-process WebSocket fan-out, TCP/socket memory buffers, and thundering-herd DB replay queries become the primary bottlenecks. The architecture scales past this via:

1. **Sharded WebSocket Edge Tier**: Multiple stateless Node/WS edge nodes behind L4/L7 load balancers (10k–25k connections per node) subscribed to Redis Pub/Sub or NATS/Kafka match topics.
2. **Redis-Backed Replay Cache**: Store the latest match balls in a Redis Sorted Set/List so `?since=<seq>` reconnects serve from Redis memory in sub-millisecond time instead of hitting PostgreSQL, paired with jittered exponential backoff on clients.
3. **PostgreSQL Read Replicas & PgBouncer**: Offload `GET /matches`, `GET /leaderboard`, and `Ask the Match` aggregations to read replicas while keeping the primary dedicated to atomic ball writes and predictions.
4. **CDN & Edge Caching**: Serve static PWA assets from a CDN and apply short-TTL (`1–2s`) caching on public read endpoints.
