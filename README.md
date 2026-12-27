# Krikbuzz Live

A mobile-first, Cricbuzz-style real-time cricket match centre built for concurrent fan traffic, featuring an always-live ball simulator, sub-second WebSocket fan-out, zero-loss reconnect replay, over-bucket fan predictions, moderated fan chat, grounded AI Q&A, and offline PWA scorecard support.

## Features

- **Live Match Centre & Ball Simulator**: Emits deliveries every 3 seconds (`demo` match: IND vs AUS, 5 overs/innings) with strict cricket math (wides/no-balls add runs without advancing overs) and seamless automatic match looping.
- **Zero-Loss WebSocket Replay**: Native `ws` server on `/ws?matchId=<id>&since=<seq>` replays missed deliveries in strict ascending order with zero gaps or duplicates before resuming live updates.
- **Over Predictions & Leaderboard**: Fans predict run buckets (`0-5`, `6-10`, `11+`) before an over begins (`+10` exact, `+3` adjacent, `0` miss) with DB-enforced over locks and uniqueness.
- **Moderated Fan Chat**: Real-time chat with sliding-window rate limiting (`5` messages / `10s` → `429`) and synchronous toxicity moderation (`422`).
- **Grounded AI ("Ask the Match" & Commentary)**: Non-blocking live ball commentary, end-of-innings 3-highlight AI summaries, and stats-grounded Q&A with Web Speech API voice input (supports Gemini, Groq, and offline deterministic mock mode).
- **Mobile-First PWA**: Cricbuzz-inspired responsive UI (`375px+` mobile-first) with Workbox Service Worker caching, `localStorage` offline scorecard persistence, and browser wicket alerts.

## Tech Stack

- **Frontend**: React 18, Vite, Tailwind CSS, `vite-plugin-pwa`, Lucide Icons, Web Speech API
- **Backend**: Node.js 20+, Express, native `ws`, `bcryptjs`, `jsonwebtoken`
- **Database**: PostgreSQL (`pg` with in-process `@electric-sql/pglite` fallback for local dev/tests)
- **Cache / PubSub**: Redis (`ioredis` with in-memory sliding-window fallback when `REDIS_URL` is unset)
- **Testing**: Vitest, Supertest, `ws`

## Repository Structure

```text
krikbuzz-live/
├── ARCHITECTURE.md          # Detailed system design, WS replay, AI guardrails & scaling
├── docker-compose.yml       # Postgres, Redis, 2x API instances + Nginx load balancer
├── nginx.conf               # Reverse proxy for /api, /ws (Upgrade), and PWA static assets
├── server/
│   ├── db/schema.sql        # PostgreSQL DDL & indexes
│   ├── src/
│   │   ├── config/          # env, PostgreSQL/PGlite pool, Redis Pub/Sub & rate limiter
│   │   ├── middleware/      # JWT auth, admin guard, chat rate limiter
│   │   ├── routes/          # health, auth, matches, predictions, chat, ask
│   │   └── services/        # cricket math, simulator, wsHub, predictions, stats, ai
│   └── tests/
│       ├── unit/            # cricket math & prediction unit tests
│       ├── contract/        # full REST API contract suite
│       └── load/            # 50-client WS latency (<1s) & reconnect replay test
└── client/
    ├── vite.config.js       # Vite + vite-plugin-pwa Workbox configuration
    └── src/
        ├── api/             # Fetch wrapper with Bearer auth
        ├── hooks/           # useAuth, useMatchSocket, useNotifications
        └── components/      # Scoreboard, BallFeed, PredictionPanel, Leaderboard, FanChat, AskMatch
```

## Setup & Running Locally

### 1. Server
```bash
cd server
cp .env.example .env
npm install
npm start
```
The server starts on `http://localhost:4000` (with WebSocket endpoint at `ws://localhost:4000/ws`).
- **Zero-config local mode**: Leave `DATABASE_URL` and `REDIS_URL` blank in `server/.env` to use the built-in in-process PGlite database and in-memory rate limiter.
- **External Postgres / Redis**: Set `DATABASE_URL` (e.g. Neon Postgres) and `REDIS_URL` (e.g. Upstash `rediss://...`).
- **Live AI**: Set `LLM_PROVIDER=gemini` with `GEMINI_API_KEY=...` (or `LLM_PROVIDER=groq` with `GROQ_API_KEY=...`). Defaults to `mock` offline mode.

### 2. Client
```bash
cd client
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api` and `/ws` to `http://localhost:4000`.

To test the production PWA and offline scorecard locally:
```bash
cd client
npm run build
npm run preview
```

### 3. Docker Compose (Multi-Instance Scaling)
Spins up PostgreSQL 16, Redis 7, `api-1` (`ENABLE_SIMULATOR=true`), `api-2` (`ENABLE_SIMULATOR=false`), and Nginx load-balancing `/api` and `/ws`:
```bash
docker compose up --build
```
Open `http://localhost:8080`.

## Automated Tests

Run the full unit, API contract, and 50-client WebSocket load test suite:
```bash
cd server
npm test
```

Run targeted suites:
- `npm run test:unit` — Cricket math (`cricket.test.js`) and prediction scoring/locks (`predictions.test.js`)
- `npm run test:contract` — Supertest REST contract tests (`api.test.js`)
- `npm run test:load` — 50 concurrent WebSocket clients `<1000ms` fan-out & zero-gap reconnect replay (`ws-load.test.js`)

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full system architecture, WebSocket reconnect replay state machine, database schema, AI grounding & quota-pacing design, and 100k-fan scaling strategy.

---

**Author**: Udit Bansal
