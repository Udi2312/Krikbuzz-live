# Krikbuzz Live

A mobile-first, real-time cricket match centre featuring an always-live ball simulator, sub-second WebSocket fan-out, zero-loss reconnect replay, over-bucket fan predictions with live leaderboard scoring, moderated rate-limited fan chat, grounded AI Q&A ("Ask the Match"), and PWA offline support.

## Architecture Overview

- **Frontend (`client/`)**: React 18 + Vite + Tailwind CSS + `vite-plugin-pwa`, featuring a sticky mobile-first scoreboard, reverse-chronological live ball feed with async AI commentary fade-in, next-over prediction panel, live leaderboard, moderated fan chat, voice-enabled "Ask the Match", and browser wicket alerts.
- **Backend (`server/`)**: Node.js + Express + native `ws` WebSocket server, PostgreSQL (`pg` with in-process `@electric-sql/pglite` fallback for zero-dependency local dev/tests when `DATABASE_URL` is unset), and Redis (`ioredis` Pub/Sub + sliding-window rate limiter with in-memory fallback when `REDIS_URL` is unset).
- **Horizontal Scaling (`docker-compose.yml` + `nginx.conf`)**: Runs `api-1` (`ENABLE_SIMULATOR=true`) and `api-2` (`ENABLE_SIMULATOR=false`) behind Nginx (`/api` and `/ws` with Upgrade headers), sharing state via PostgreSQL and broadcasting real-time events across instances via Redis Pub/Sub (`krikbuzz:match:<matchId>`).

## Setup & Running Locally

### 1. Server
```bash
cd server
cp .env.example .env
# Optional: omit DATABASE_URL/REDIS_URL in .env for instant in-process PGlite + in-memory Redis fallback
npm install
npm start
```

### 2. Client
```bash
cd client
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api` and `/ws` to `http://localhost:4000`.

### 3. Docker Compose (Multi-Instance G1 Setup)
```bash
docker compose up --build
```
Open `http://localhost:8080`. Nginx load-balances across `api-1` and `api-2` backed by PostgreSQL 16 and Redis 7.

## Automated Tests

Run all unit, API contract, and 50-client WebSocket latency/replay load tests:
```bash
cd server
npm test
```

Targeted test suites:
- `npm run test:unit` — Cricket math (`cricket.test.js`) and prediction lock/scoring (`predictions.test.js`)
- `npm run test:contract` — Supertest suite covering auth, simulation RBAC, replay, predictions, chat moderation/rate-limiting, and grounded Ask the Match (`api.test.js`)
- `npm run test:load` — 50 concurrent `ws` clients (<1000ms fan-out) + 5-client disconnect/reconnect `?since=<seq>` zero-gap, zero-duplicate replay (`ws-load.test.js`)

---

## Design Walkthrough

### 1. How reconnecting fans get missed balls without gaps or duplicates
When a client reconnects to `/ws?matchId=<id>&since=<lastSeq>`, `WsHub` (`server/src/services/wsHub.js`) immediately attaches the socket to the match room in `state = 'REPLAYING'` with an internal `buffer = []` and `lastSentSeq = since`. Any live deliveries broadcasted while the asynchronous PostgreSQL query (`SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`) is in flight are pushed into `socket.buffer` instead of being written to the socket. Once the DB rows are streamed to the client (updating `lastSentSeq = row.seq`), the hub sorts `socket.buffer` by `seq ASC`, sends only buffered balls where `item.seq > socket.lastSentSeq` (eliminating any overlap between the DB snapshot and concurrent live broadcasts), flushes non-ball events, and transitions the socket to `state = 'LIVE'`. Because `seq` is atomically incremented inside a PostgreSQL transaction (`SELECT ... FOR UPDATE` on `matches`), every delivery has a strict, gap-free total order.

### 2. How AI hallucinations are prevented in "Ask the Match" and commentary
- **Ask the Match (`services/stats.js` + `services/ai.js`)**: The LLM never sees free-form guesses or unverified context. First, `computeMatchFacts` queries PostgreSQL and deterministically aggregates innings scorecards, batter runs/balls/fours/sixes/strike rates, bowler overs/runs/wickets/economies, over-by-over totals, and fall of wickets. The LLM is invoked with `temperature: 0` and an explicit guardrail system prompt instructing it to answer *only* from `MATCH_DATA` JSON and reply `"I cannot answer that from the current match data."` for anything outside it (weather, external cricket history, unrecorded players). In offline/mock mode, a deterministic stat resolver enforces the exact same refusal rule.
- **Live Ball Commentary**: Commentary generation is completely decoupled (`fire-and-forget`) from ball persistence and WebSocket broadcast so AI latency never delays live deliveries. The LLM receives *only* the single delivery's JSON with a strict one-sentence, max-20-word prompt forbidding invented fielders, venues, or external stats, backed by a 4000ms timeout and deterministic fallback template.

### 3. What breaks first at 100,000 concurrent fans and how the architecture scales past it
At 100,000 concurrent fans, **single-process Node.js WebSocket fan-out and TCP/file-descriptor saturation** break first: even with pre-serialized JSON payloads, iterating over 100k sockets in one event loop blocks `ws.send` backpressure buffers, saturates memory (~hundreds of MBs for socket buffers), and exhausts ephemeral ports/CPU on TLS termination. Secondary bottlenecks are **PostgreSQL connection exhaustion** if thousands of reconnecting clients hit `GET /balls` or DB replay simultaneously during a thundering herd, and **Redis Pub/Sub single-channel fan-out** if one process receives every chat/ball event.

To scale past 100,000 concurrent fans:
1. **Horizontally shard WebSocket edge nodes** behind L4/L7 load balancers (each holding 10k–25k connections) subscribed to Redis Pub/Sub or Kafka/NATS topics.
2. **Cache recent balls in Redis (`Sorted Set` / `List` per match)** so `?since=<seq>` reconnect replays serve from Redis memory in sub-millisecond time instead of querying PostgreSQL, plus **jittered exponential backoff** on clients to prevent reconnect storms.
3. **Read replicas + PgBouncer** for PostgreSQL reads (`GET /matches`, `GET /leaderboard`, `Ask the Match` stats), keeping the primary DB dedicated to atomic ball writes and predictions.
4. **Edge/CDN caching** for static PWA assets and short-TTL (`1–2s`) caching on public read endpoints (`GET /matches`, `GET /leaderboard`).
