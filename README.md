# Krikbuzz Live

A production-grade live cricket match centre. Krikbuzz Live keeps a simulated T20 match (`demo`) running forever — one delivery every ~2.5 seconds — and streams every ball to every connected fan in under a second, with a correct scorecard, over predictions, a live leaderboard, moderated fan chat and an AI match assistant that only answers from stored match data.

## Live deployment

| Piece | URL |
| --- | --- |
| Web app (Next.js on Vercel) | https://krikbuzz-live-three.vercel.app |
| API + WebSocket hub (Fastify on Railway) | https://api-production-9ecb7637.up.railway.app/api |
| WebSocket endpoint | wss://api-production-9ecb7637.up.railway.app/ws?matchId=demo&since=0 |
| PostgreSQL (Neon) + Redis (Upstash) | provisioned per project |

The demo match loops through innings and full match cycles indefinitely. Ball sequence numbers keep increasing across cycles and never reset.

## Features

- **Authentication and roles** — email/password signup and login, Argon2id password hashing, HS256 JWT bearer tokens, server-side `fan` and `admin` roles. Administrators are produced only through the `ADMIN_EMAILS` environment allowlist; clients can never submit a role.
- **Live feed** — every delivery is persisted in PostgreSQL with a globally increasing sequence number. The scoreboard shows runs, wickets, overs (legal balls only) and run rate, correct to the ball, with per-batter runs, targets and extras.
- **Realtime** — native WebSocket fan-out (`ws` library) with PostgreSQL `LISTEN/NOTIFY` as the fast lane and Redis pub/sub as the cross-instance bus. A reconnecting client sends its last sequence number and receives every missed ball, in order, before live events. Live delivery stays well inside one second (measured p95 ≈ 105 ms at 50 clients).
- **Predictions** — fans predict the runs bucket (`0-5`, `6-10`, `11+`) for the next over. Predictions lock when the over starts, are one per fan per over (enforced by a database unique constraint), and settle transactionally when the over completes. Exact bucket scores 10 points, an adjacent bucket scores 3.
- **Leaderboard** — rank, username, total points and hit rates, updated after every settlement.
- **Fan chat** — realtime per-match chat with a shared 5-messages-per-10-seconds rate limit (HTTP 429) and AI moderation that blocks abuse with HTTP 422 before the message is ever stored or broadcast.
- **AI commentary** — one concise commentary line per ball, generated asynchronously from the stored ball data (never from model imagination), persisted and streamed to connected fans. Boundary and wicket balls get priority AI budget; the remainder fall back to a deterministic, factual template line. AI-generated lines are marked in the UI.
- **Ask the Match** — statistical questions are computed deterministically from the database; anything else is answered by a model that only sees a verified fact sheet and is required to refuse when the data cannot answer.
- **Innings summaries** — three grounded highlights generated when an innings ends.
- **Product quality** — mobile-first responsive UI, keyboard and screen-reader basics, loading/empty/error/reconnecting states, PWA shell with offline scorecard caching and browser notifications for wickets.

## Technology stack

| Layer | Choices |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn-style components, Lucide icons, Framer Motion |
| API | Fastify 5, TypeScript, native WebSocket (`ws`), Zod validation, `jose` JWT, `@node-rs/argon2` |
| Worker | Node.js + BullMQ 6, ioredis, `pg` LISTEN/NOTIFY |
| Data | Neon PostgreSQL 17 via Prisma ORM, Upstash Redis |
| AI | OpenRouter (primary) with Google Gemini (fallback) behind one provider abstraction with circuit breakers |
| Testing | Vitest, Playwright, custom WebSocket load harness (k6 scripts included) |
| Tooling | pnpm workspaces, tsup, tsx, ESLint/TypeScript strict mode |

## Project structure

```
krikbuzz-live/
├── apps/
│   ├── web/                 Next.js frontend (app router, components, hooks, lib)
│   ├── api/                 Fastify API + WebSocket hub (modules, services, middleware, plugins)
│   └── worker/              Simulator + BullMQ processors + outbox relay
├── packages/
│   ├── shared/              Types, Zod schemas, cricket math, channel names
│   ├── database/            Prisma schema, migrations, client, seed, outbox helpers
│   └── ai/                  Provider abstraction, prompts, parsers, orchestrator
├── tests/
│   ├── unit/                Cricket math and AI protocol tests
│   ├── integration/         Auth, matches, predictions, chat, ask (runs against the API)
│   ├── websocket/           Replay, ordering and 50-client fan-out tests
│   ├── e2e/                 Playwright journeys (mobile + desktop)
│   └── load/                WebSocket fan-out harness and k6 scripts
├── scripts/                 Role entrypoint, admin bootstrap, comment-policy audit
├── docker-compose.yml       Local Postgres + Redis for Docker-based development
└── railway.json             Railway build/deploy configuration
```

## Prerequisites

- Node.js 22+ (24 recommended)
- pnpm 10+ (`corepack enable`)
- A PostgreSQL database (Neon recommended; or `docker compose up -d postgres`)
- A Redis database (Upstash recommended; or `docker compose up -d redis`)
- Optional: OpenRouter and Gemini API keys for AI features

## Installation

```bash
pnpm install
pnpm db:generate
```

## Environment configuration

Copy `.env.example` to `.env` and fill in real values. The application validates its environment at boot and fails fast on anything missing.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Pooled PostgreSQL URL used by the application |
| `DIRECT_URL` | Direct PostgreSQL URL used for migrations and the LISTEN connection |
| `REDIS_URL` | Redis URL (`rediss://` for TLS) |
| `JWT_SECRET` | Long random secret for signing tokens |
| `ADMIN_EMAILS` | Comma-separated allowlist that controls which signups become admins |
| `CORS_ORIGINS` | Comma-separated allowed browser origins |
| `OPENROUTER_API_KEY` / `GEMINI_API_KEY` | AI provider credentials (server-side only) |
| `AI_*_MODEL` | OpenRouter model per task; `GEMINI_MODEL` is the fallback model |
| `BALL_INTERVAL_MS` | Simulator cadence (1000–3000 ms; the demo runs at 2500 ms) |
| `COMMENTARY_AI_DAILY_BUDGET` | Daily AI commentary request budget |
| `WS_*` | WebSocket limits, heartbeat and backpressure thresholds |
| `NEXT_PUBLIC_API_BASE_URL` / `NEXT_PUBLIC_WS_URL` | Frontend API and WebSocket URLs |

Never commit the real `.env`; it is git-ignored. `.env.example` documents every variable with placeholder values.

## Database setup

```bash
pnpm db:migrate:dev     # create/apply migrations during development
pnpm db:migrate         # prisma migrate deploy in production
pnpm db:seed            # ensures the demo match and first innings exist
```

The schema models users, matches, innings, balls, comments, predictions, chat messages, innings summaries and transactional outbox events with foreign keys, unique constraints and covering indexes.

## Local development

```bash
docker compose up -d postgres redis   # optional, if not using Neon/Upstash
pnpm --filter @krikbuzz/api dev        # API + WebSocket hub on :8080
pnpm --filter @krikbuzz/worker dev     # simulator + processors
pnpm --filter @krikbuzz/web dev        # frontend on :3000
```

The frontend reads `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_WS_URL` from `apps/web/.env.local` and falls back to `http://localhost:8080/api` and `ws://localhost:8080/ws`.

## Testing

```bash
pnpm test                # unit + integration + websocket suites (Vitest)
pnpm --filter @krikbuzz/tests test:e2e   # Playwright against the configured web URL
pnpm --filter @krikbuzz/tests test:load  # 50-client WebSocket fan-out harness
```

Integration and WebSocket suites default to the live API (`KRIKBUZZ_API_BASE` overrides) and tolerate live match boundaries. k6 scripts for HTTP and WebSocket load profiles live in `tests/load/`.

## Production build

```bash
pnpm build:server       # shared -> database -> ai -> api -> worker
pnpm build:web          # Next.js production build
pnpm start              # runs api or worker based on KRIKBUZZ_ROLE
```

## Deployment

- **Railway (api + worker):** deploy the repository root with `railway up --service api` and `railway up --service worker`. `KRIKBUZZ_ROLE` selects the entrypoint, `railway.json` pins the builder and restart policy, and the api service health-checks `/api/health`.
- **Vercel (web):** import the repository with root directory `apps/web`, set `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_WS_URL`, and deploy.
- **Migrations:** run `pnpm db:migrate` against the production database when a new migration lands.

## API endpoints

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/health` | `{"status":"ok"}` |
| POST | `/api/auth/signup` | `{email,password,name}` → `{token,user}` |
| POST | `/api/auth/login` | `{email,password}` → `{token,user}` |
| GET | `/api/users/me` | Bearer token |
| GET | `/api/matches` | Match list with live cycle, innings and sequence head |
| GET | `/api/matches/:id/state` | Scoreboard, recent balls, latest summary, batter scores |
| GET | `/api/matches/:id/balls?since=<seq>` | Every ball after `seq`, ascending |
| WS | `/ws?matchId=<id>&since=<seq>` | Reconnect replay then live events |
| POST | `/api/matches/:id/predictions` | `{innings,over,bucket}` (auth, next over only) |
| GET | `/api/matches/:id/predictions/upcoming` | Current target over + your prediction |
| GET | `/api/matches/:id/predictions/mine` | Your prediction history |
| GET | `/api/matches/:id/leaderboard` | Ranked points table |
| POST | `/api/matches/:id/chat` | `{text}` (auth, rate-limited, moderated) |
| GET | `/api/matches/:id/chat?limit=` | Recent messages |
| POST | `/api/matches/:id/ask` | `{question}` → `{answer}` |
| POST | `/api/matches/:id/simulate` | Admin only: `{action:"advance"\|"pause"\|"resume", intervalMs?}` |

## Administrator setup

Signups whose email appears in `ADMIN_EMAILS` are granted the admin role server-side; existing accounts are promoted on their next login. Admin-only endpoints (such as `/simulate`) verify the role from the signed token on every request.

## Troubleshooting

- **API fails to start** — the environment validator prints the missing variable; fill `.env` and retry.
- **No balls are flowing** — ensure exactly one worker can reach Redis and that `simulator:lock:demo` is not held by a stale instance; the lock self-expires after `LOCK_TTL_SECONDS`.
- **WebSocket replay feels capped** — replay covers the most recent 600 balls; older history is available through `GET /balls?since=`.
- **AI commentary shows no badge** — commentary falls back to the factual template engine when provider budgets or quotas are exhausted; the badge appears only on model-generated lines.
- **Chat returns 503** — the shared rate limiter could not reach Redis; retry shortly.

## License

MIT — see [LICENSE](./LICENSE).
