# Krikbuzz Live

A production-grade live cricket match centre. Krikbuzz Live keeps a simulated T20 match (`demo`) running forever — one delivery every ~2.5 seconds — and streams every ball to every connected fan in under a second, with a correct scorecard, over predictions, a live leaderboard, moderated fan chat and an AI match assistant that only answers from stored match data.

## Live deployment

| Piece | URL |
| --- | --- |
| Web app (Next.js on Vercel) | https://krikbuzz-live-three.vercel.app |
| API + WebSocket hub (Fastify on Railway) | https://api-production-9ecb7637.up.railway.app/api |
| WebSocket endpoint | wss://api-production-9ecb7637.up.railway.app/ws?matchId=demo&since=0 |
| PostgreSQL (Neon) + Redis (Railway private network) | provisioned per project |

The demo match loops through innings and full match cycles indefinitely. Ball sequence numbers keep increasing across cycles and never reset.

## What we built (3 lines)

1. Krikbuzz Live is a real-time cricket match centre where a simulator keeps a T20 demo match alive forever and every ball fans out to all connected fans over WebSockets in under a second, with sequenced replay for reconnecting fans.
2. Fans predict per-over runs buckets against a live leaderboard, chat with AI moderation, and get grounded AI commentary, per-innings highlights and an "Ask the match" assistant that only answers from stored match data and refuses the rest.
3. Built as a pnpm monorepo (Next.js 16 + Fastify 5 + worker with BullMQ, PostgreSQL via Prisma, Redis pub/sub, wicket web push, offline PWA and voice Q&A) deployed on Vercel + Railway with Neon Postgres.

## Requirement coverage

| Requirement | Status | Implementation | Verify on the live link |
| --- | --- | --- | --- |
| M1 Auth and roles | Done | `apps/api/src/modules/auth.ts`, `middleware/auth.ts` — Argon2id + JWT, roles from the signed token, admins from `ADMIN_EMAILS` only | Fan token on `/simulate` returns 403 |
| M2 Live feed and scoreboard | Done | `Ball` ledger with per-ball snapshot; `packages/shared/src/cricket.ts` overs/run-rate math (legal balls only) | Scoreboard correct on every delivery |
| M3 Realtime under 1 s + reconnect replay | Done | `apps/api/src/websocket/hub.ts` — PG LISTEN/NOTIFY fast lane + Redis pub/sub, replay-then-live handover | Reconnect with `since=<lastSeq>`; 50-client harness p95 ≈ 105 ms |
| M4 Predictions and leaderboard | Done | `services/predictions.ts` + unique constraint + settlement inside the ball transaction | Predict next over 201, repeat 409, started over locked |
| M5 Chat with rate limit + AI moderation | Done | `services/chat.ts` — Redis sliding window (5/10 s → 429), blocklist + AI verdict (422) | Sixth message in 10 s → 429; abuse → 422 |
| M6a Commentary per ball, never blocking | Done | BullMQ commentary processor, facts-only prompt, factual template fallback | Every ball has a line; feed never waits on AI |
| M6b Ask the match, grounded | Done | `services/ask.ts` — deterministic DB answers first, fact-sheet protocol, refusal over guessing | "Who is the top scorer?" vs "Who will win?" |
| M7 Product quality | Done | Mobile-first UI (320 px), loading/empty/error states, aria and keyboard support | Open on a phone, tab through the UI |
| G1 Scale-out with Redis pub/sub | Done | Stateless hub + per-match channels + Redis Lua simulator lock | Second instance fans out through the same channels |
| G2 Innings summary, 3 highlights | Done | BullMQ summary processor from stored facts | Summary card at each innings end |
| Bonus: wicket push, offline PWA, voice ask | Done | Real VAPID web push, service-worker scorecard cache, Web Speech API | Bell subscribes; offline shows last scorecard; mic asks |

## Verify the live system in 60 seconds

```bash
curl https://api-production-9ecb7637.up.railway.app/api/health
# {"status":"ok"}

curl https://api-production-9ecb7637.up.railway.app/api/matches
# demo match with cycle, innings and currentSeq

npx wscat -c "wss://api-production-9ecb7637.up.railway.app/ws?matchId=demo&since=0"
# welcome -> replayed balls in order -> synced -> a new ball every ~2.5 s
```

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
- **Product quality** — mobile-first responsive UI (fits 320 px with zero horizontal overflow), keyboard and screen-reader basics, loading/empty/error/reconnecting states and a PWA shell with offline scorecard caching.
- **Wicket push notifications** — real Web Push (VAPID) through the service worker, so fans are notified even with the tab closed. Subscriptions are per user, dead endpoints are pruned on 404/410, and the bell in the header manages the whole flow.
- **Voice Ask the Match** — the mic button transcribes a question with the Web Speech API and reads grounded answers back aloud with speech synthesis.

## Technology stack

| Layer | Choices |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn-style components, Lucide icons, Framer Motion |
| API | Fastify 5, TypeScript, native WebSocket (`ws`), Zod validation, `jose` JWT, `@node-rs/argon2` |
| Worker | Node.js + BullMQ 6, ioredis, `pg` LISTEN/NOTIFY |
| Data | Neon PostgreSQL 17 via Prisma ORM, Railway Redis (private network) |
| AI | Google Gemini (primary) and OpenRouter (fallback) behind one provider abstraction with circuit breakers; order configurable via `AI_PROVIDER_ORDER` |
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
- A Redis database (Railway Redis, Upstash or `docker compose up -d redis`)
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
| `AI_PROVIDER_ORDER` | Provider chain order, e.g. `gemini,openrouter`; Gemini leads by default because its free tier allows far more daily requests |
| `AI_*_MODEL` | OpenRouter model per task; `GEMINI_MODEL` is the fallback model |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Web Push key pair for wicket notifications (`npx web-push generate-vapid-keys`) |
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
| GET | `/api/push/config` | VAPID public key for the browser push subscription |
| POST | `/api/push/subscribe` | `{endpoint,keys:{p256dh,auth}}` (auth) stores a wicket push subscription |
| POST | `/api/push/unsubscribe` | `{endpoint}` (auth) removes the caller's subscription |

## Administrator setup

Signups whose email appears in `ADMIN_EMAILS` are granted the admin role server-side; existing accounts are promoted on their next login. Admin-only endpoints (such as `/simulate`) verify the role from the signed token on every request.

## Test accounts

The live deployment ships with a ready-made fan account for quick access:

| Role | Email | Password |
| --- | --- | --- |
| Fan (demo) | `demo.fan@krikbuzz.live` | `Krikbuzz-Demo-2026!` |

Anyone can also create a fresh fan account through the signup page in seconds — the API contract (`POST /api/auth/signup`) is open to all. The administrator account belongs to the repository owner and is driven by the `ADMIN_EMAILS` allowlist; evaluators can confirm server-side role enforcement by calling `POST /api/matches/demo/simulate` with any fan token and receiving HTTP 403.

## AI usage log

How AI was used while building Krikbuzz Live:

- **Code assistance** — AI coding assistants were used for scaffolding components, drafting TypeScript utilities and debugging build or type errors. Every generated section was read, tested and adapted by the author, who owns and can explain the final code; the comment-free source policy (`pnpm audit:code`) and the strict TypeScript build keep the shipped surface deliberate.
- **Runtime AI features (in-product, graded)** — per-ball commentary, chat moderation, "Ask the match" and innings summaries call Google Gemini first with OpenRouter as fallback behind one provider abstraction (`packages/ai`), with circuit breakers, per-task models, daily budgets and factual template fallbacks. Models only ever see facts computed from the database, never free-form context.
- **No AI-generated match state** — the cricket simulation is deterministic server-side logic (`apps/worker/src/simulator`); no model output ever becomes match state, so the scoreboard is always reproducible from stored deliveries.

## Troubleshooting

- **API fails to start** — the environment validator prints the missing variable; fill `.env` and retry.
- **No balls are flowing** — ensure exactly one worker can reach Redis and that `simulator:lock:demo` is not held by a stale instance; the lock self-expires after `LOCK_TTL_SECONDS`.
- **WebSocket replay feels capped** — replay covers the most recent 600 balls; older history is available through `GET /balls?since=`.
- **AI commentary shows no badge** — commentary falls back to the factual template engine when provider budgets or quotas are exhausted; the badge appears only on model-generated lines. Free-tier keys allow a limited number of model calls per day (Gemini about 250, OpenRouter about 50 without credit), so `COMMENTARY_AI_DAILY_BUDGET` keeps highlights inside the quota; adding 10 dollars of OpenRouter credit unlocks 1000 free-model requests per day, after which `AI_PROVIDER_ORDER=openrouter,gemini` makes OpenRouter primary again.
- **Chat returns 503** — the shared rate limiter could not reach Redis; retry shortly.
- **Push notifications do not arrive** — check that `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are set on both Railway services, that the bell shows the on state, and that the browser granted notification permission; iOS additionally requires the PWA to be installed to the home screen.

## Known limitations

- WebSocket replay covers the most recent 600 balls; older history is served through `GET /api/matches/:id/balls?since=` rather than the socket.
- AI commentary has a daily request budget (`COMMENTARY_AI_DAILY_BUDGET`); boundary and wicket balls get priority, and once the budget or a provider quota is exhausted every line falls back to the deterministic factual template (no AI badge).
- The 5-messages-per-10-seconds chat limit is enforced per user per match at request time on a Redis sliding window. Because AI moderation adds a few seconds of latency to every message, six strictly sequential messages can legitimately span more than ten seconds of wall clock and all be accepted; six rapid messages are always rejected — the sixth with HTTP 429, as the integration suite verifies.
- `simulate pause` stops generation within one tick; the in-flight delivery still completes, so at most one extra ball can land after the pause call.
- "Ask the match" answers common statistical questions deterministically from SQL and everything else through the grounded model; unusual phrasings can occasionally be matched loosely by the deterministic layer, so a question may be answered with a related grounded fact instead of a refusal. It never invents numbers either way.
- A single Redis instance backs pub/sub, BullMQ and rate limiting; it is the first single-piece bottleneck at very large scale (see the scaling order in ARCHITECTURE.md).
- No 100,000-fan load test has been executed; the sub-second delivery figures come from the 50-client WebSocket harness (`pnpm --filter @krikbuzz/tests test:load`).
- Web Push requires browser support (Safari requires the PWA installed to the home screen), and voice ask requires a browser with the Web Speech API.

## License

MIT — see [LICENSE](./LICENSE).
