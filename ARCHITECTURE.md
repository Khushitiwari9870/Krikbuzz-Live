# Krikbuzz Live — Architecture

## High-level architecture

```mermaid
flowchart TB
    subgraph clients["Fans (mobile / desktop / PWA)"]
        WEBUI["Next.js web app<br/>match centre PWA"]
    end
    subgraph vercel["Vercel"]
        NEXT["Next.js production build<br/>(apps/web)"]
    end
    subgraph railway["Railway"]
        API["Fastify API + WS hub<br/>(apps/api, stateless)"]
        WORKER["Worker<br/>(apps/worker: simulator,<br/>BullMQ processors, outbox relay)"]
        REDIS[("Redis<br/>pub/sub + BullMQ + rate limits")]
    end
    subgraph neon["Neon"]
        PG[("PostgreSQL 17<br/>Prisma, balls ledger, outbox")]
    end

    WEBUI -->|HTTPS REST| NEXT
    WEBUI -->|"WSS /ws?matchId=&since="| API
    API <-->|pub/sub + cache| REDIS
    API -->|queries / replay| PG
    API <-->|"LISTEN/NOTIFY fast lane"| PG
    WORKER -->|ball transactions / settlement| PG
    WORKER -->|queues + lock + commands| REDIS
    WORKER -->|"NOTIFY after commit"| PG
    NEXT -.->|static assets only| WEBUI
```

Three runtime processes share two data stores:

1. **API** (`apps/api`) — Fastify REST endpoints plus a native WebSocket hub (`ws`). Stateless; scales horizontally.
2. **Worker** (`apps/worker`) — owns the cricket simulator, BullMQ processors (commentary, summaries) and the transactional outbox relay. Exactly one instance can own the simulator lock at a time.
3. **Web** (`apps/web`) — Next.js App Router client. All realtime state is server-authoritative.

## Frontend/backend communication

The browser talks to two origins: the REST API for reads/writes and the WebSocket hub for the live stream. After a page load the client fetches `GET /matches/demo/state` once (scoreboard, recent 12 balls with commentary, latest innings summary, batter scores), seeds the UI, then opens `ws://…/ws?matchId=demo&since=<newest seq>` and never polls again. Every later scoreboard change is derived from `ball` events; chat and commentary arrive on the same socket. The socket client tracks the last processed sequence, reconnects with exponential backoff and jitter (1 s → 15 s), deduplicates by sequence and surfaces `connecting | live | reconnecting | offline` states in the UI.

## Database design

Prisma models (`packages/database/prisma/schema.prisma`):

- `User` — email (unique), Argon2id hash, name, role (`FAN`/`ADMIN`).
- `Match` — id (`demo`), title, teams, `oversLimit`, `currentSeq` (atomic sequence counter), `currentCycle`, `currentInnings`.
- `Innings` — runs, wickets, `legalBalls`, extras, striker/non-striker/bowler, next batsman index, target. Unique per `(matchId, cycle, number)`.
- `Ball` — immutable delivery ledger. Unique `(matchId, seq)`; indexed `(matchId, cycle, inningsNumber, overNumber)` and `(inningsId, overNumber)`. Each row stores the derived match snapshot at that ball (team runs/wickets/legal balls, over runs, flags for over and innings completion) so the scoreboard is always derivable from persisted data alone.
- `Comment` — one commentary line per ball, unique on both `ballId` and `(matchId, seq)`, with the producing provider recorded.
- `Prediction` — unique `(userId, matchId, cycle, inningsNumber, overNumber)`; status `PENDING → EXACT | ADJACENT | MISSED` with points and actual runs.
- `ChatMessage` — indexed `(matchId, createdAt)`.
- `InningsSummary` — three grounded highlights per completed innings.
- `OutboxEvent` — `PENDING/DONE` event ledger with attempts counter.

The sequence counter lives on the `Match` row and is incremented inside the same transaction that inserts the ball, so the `(matchId, seq)` unique constraint can never be violated even if two simulators race.

## Scoring engine

`decideDelivery` (apps/worker/src/simulator/probabilities.ts) draws from phase-weighted distributions (powerplay, middle, death) plus extras rules: wides and no-balls add exactly one run and do **not** count as legal balls; byes and leg-byes are legal deliveries that add extras without bat runs. The engine (apps/worker/src/simulator/engine.ts) then, inside one Prisma transaction:

1. Loads or transitions the live innings (completing the previous one when 10 wickets fall, the over limit is reached or a chase target is achieved).
2. Increments `Match.currentSeq` and reads the new sequence atomically.
3. Computes the ball label, over progress, over-run accumulation, strike rotation (odd runs, byes, over ends, wickets) and the next batsman.
4. Writes the immutable `Ball` row with the full snapshot, updates the `Innings` aggregate, records an outbox event, and settles predictions for the over if it just completed — all before commit.

Scoreboard integrity rules: total runs = bat runs + extras; overs advance only on legal balls; run rate = runs × 6 ÷ legalBalls; a chase ends the innings the moment runs ≥ target. A mid-over innings end settles the partial over's predictions and marks any predictions for future overs of that innings as `MISSED`.

## Simulator lifecycle

- **Bootstrapping:** the worker upserts the `demo` match and ensures a live innings exists.
- **Ownership:** a Redis Lua lock (`simulator:lock:demo`, TTL 15 s, renewed each tick) guarantees a single owner. Losing the lock (network blip, another worker) stops generation immediately.
- **Cadence:** fixed-rate ticks every `BALL_INTERVAL_MS` (1000–3000 ms, default 2800 ms; production runs 2500 ms) with an in-flight guard so a slow transaction can never stack.
- **Control plane:** an admin can publish `advance`, `pause`, `resume` or an interval change on the simulator command channel; the owner applies them on the next tick.
- **Restart safety:** state is rebuilt entirely from the innings aggregates, so a worker restart resumes mid-over without gaps, and sequence numbers never reset across innings or cycles.

## WebSocket event flow

Two parallel delivery paths converge on the hub:

1. **PostgreSQL LISTEN/NOTIFY** (`krikbuzz_ball_events`) — the worker notifies a dedicated `pg` connection right after the ball transaction commits. This is the sub-100 ms fast lane for balls.
2. **Redis pub/sub** (`match:<id>:events`) — carries every event type (balls, chat, commentary, summaries) and is what makes multi-instance fan-out work.

The hub keeps per-connection state (last delivered sequence, pong timestamps, buffering mode), enforces per-IP and total connection limits, sends protocol pings every `WS_HEARTBEAT_MS`, terminates stale peers after three missed heartbeats and terminates any connection whose socket buffer exceeds `WS_BUFFER_LIMIT_BYTES` (backpressure protection).

## Reconnection and replay algorithm

Race-safe handover, in order:

1. On upgrade, validate `matchId` and `since`, then accept the connection and emit `welcome`.
2. Confirm the Redis subscription for the match **before** querying history; every event that arrives from this moment is buffered per connection (not dropped, not delivered).
3. Read the current head (`Match.currentSeq`) and replay historical balls `since < seq ≤ head` from PostgreSQL in ascending order, attaching stored commentary.
4. Flip the connection to live mode, then merge the buffer: sort balls by sequence, skip anything at or below the replay cursor, deliver the rest.
5. Emit `synced` with the cursor. Live events are deduplicated by `seq > lastSeq` for the connection's lifetime.
6. If the client's cursor is already at the instance's freshly-observed live head (seen in the last 15 s), the replay query is skipped entirely — nothing can have been missed.

Clients that reconnect send their last processed sequence as `since` and receive every missed ball in order before live traffic.

## Sequence-number strategy

`Match.currentSeq` is a monotonically increasing integer incremented inside the ball transaction. It never resets: innings transitions and simulation cycles do not touch it. It serves as the publication cursor (replay high-water mark), the client cursor and the dedup key. The `(matchId, seq)` unique constraint plus counter increment inside the transaction make duplicate or out-of-order sequences impossible.

## Ball lifecycle (end to end)

```mermaid
sequenceDiagram
    autonumber
    participant W as Worker (simulator)
    participant PG as PostgreSQL
    participant R as Redis
    participant A as API (WS hub)
    participant F as Fan (browser)

    W->>PG: BEGIN ball transaction<br/>(increment currentSeq, insert Ball,<br/>update Innings, settle predictions)
    PG-->>W: committed
    W->>PG: NOTIFY krikbuzz_ball_events (payload)
    W->>R: XADD outbox event (fallback)
    W->>R: enqueue commentary / wicket-push jobs
    PG-->>A: LISTEN delivery (sub-100 ms fast lane)
    A->>F: {"type":"ball", seq, ...} (live sockets)
    A->>R: PUBLISH match:demo:events (cross-instance)
    R-->>A: fan-out on every API instance
    Note over F: reconnect sends since=<lastSeq>,<br/>hub replays the gap from PG first,<br/>then flips to live and emits "synced"
```

## Authentication and authorization flow

```mermaid
sequenceDiagram
    autonumber
    participant F as Fan (browser)
    participant A as API
    participant PG as PostgreSQL

    F->>A: POST /api/auth/signup {email, password, name}
    A->>PG: create user (Argon2id hash, role from ADMIN_EMAILS allowlist)
    A-->>F: {token (HS256 JWT), user {role}}
    Note over F: token stored in localStorage,<br/>sent as Bearer on every request
    F->>A: any request + Authorization: Bearer <token>
    A->>A: onRequest hook verifies signature<br/>and maps role from the signed claims
    alt admin-only endpoint (POST /matches/:id/simulate)
        A-->>F: 403 unless the token's role is ADMIN
    end
    A-->>F: 200/201 response
```

Roles are assigned exclusively on the server: `roleForEmail` reads the `ADMIN_EMAILS` environment allowlist at signup, existing accounts are promoted on their next login, and clients can never submit a role. Every protected handler calls `requireUser` or `requireAdmin`, which read the role from the verified token, not from the request.

## Technical trade-offs

| Decision | Chosen | Rejected alternative | Why |
| --- | --- | --- | --- |
| Realtime transport | native `ws` WebSocket hub | Socket.IO | no sticky sessions needed, smaller payload protocol, full control of replay semantics; the hub is stateless so instances scale horizontally behind Redis pub/sub |
| Ball broadcast path | PostgreSQL LISTEN/NOTIFY (fast lane) + Redis pub/sub (bus) | Redis only | balls fan out in the same region as the database commit without a Redis hop; Redis still guarantees cross-instance delivery and carries every other event type |
| Delivery guarantee | transactional outbox + at-least-once with client `seq` dedup | exactly-once messaging | true exactly-once is impractical; the unique `(matchId, seq)` constraint plus `seq > lastSeq` filtering gives the same visible result |
| Prediction settlement | inside the ball transaction | scheduled job | scores can never lag or double-settle; the over that completes a prediction is the same transaction that inserts its last ball |
| AI placement | async BullMQ jobs + deterministic fallbacks | inline AI in request path | live feed never waits on a model; budgets and provider failures degrade to factual templates instead of breaking |
| State on the wire | server-authoritative ball snapshots | client-side scorekeeping | every ball row carries the derived score, so any client can rebuild the scoreboard from the ledger alone and no client bug can corrupt state |
| Auth | stateless JWT + Argon2id | server sessions | no session store to scale or lose; roles ride inside the signed token and are re-checked per request |

## Known limitations

- Socket replay is bounded to the last 600 balls; older history is reachable only through `GET /api/matches/:id/balls?since=`.
- The chat rate limiter is correct but its window is measured at request time, so AI moderation latency can stretch six sequential messages past ten seconds of wall clock (six concurrent messages always trigger the 429).
- Deterministic "Ask the match" routing can match an unusual phrasing loosely and answer with a related grounded fact instead of refusing; it never fabricates numbers.
- The worker honours `pause` on the next tick, so one in-flight delivery may still land.
- Redis is a single instance and the first single-piece scale ceiling; no 100k-client load test has been run.
- Web Push and voice ask depend on browser capabilities (iOS Safari needs the PWA installed for push).

## Redis pub/sub and multi-instance support

Every API instance subscribes to the per-match channel of any match with connected fans. Redis pub/sub carries each instance's outbound events to every other instance, so a fan connected to instance B still receives a ball generated while instance A handled the traffic. Rate limiting (chat) uses a shared sorted-set window in Redis, so limits hold across instances. BullMQ queues are keyed in the same Redis database.

## Transactional outbox

Every persisted domain event is written as an `OutboxEvent` row **in the same transaction** as its data (ball, chat). The worker's relay loop sweeps `PENDING` events older than four seconds (fresh events are published immediately after commit), publishes each to the match channel and marks it `DONE`; failures bump an attempts counter and retry until a cap. Committed events therefore survive Redis outages without ever blocking the live path.

## Prediction settlement

Settlement runs inside the ball transaction that completes the over: pending predictions for `(match, cycle, innings, over)` are scored with `bucketPoints` (exact 10, adjacent 3, otherwise 0), stamped with the actual over runs and marked settled. Innings-ending partial overs settle with the accumulated runs, and predictions for future overs that never happened are closed as `MISSED`. The leaderboard service aggregates settled predictions and caches per match in Redis until the next over completes.

## Chat moderation

Order of operations per message: authentication → shared Redis sliding-window rate limit (5 messages / 10 s per user per match → HTTP 429) → local blocklist prefilter (HTTP 422) → AI moderation → persistence → outbox broadcast. Moderation asks for a strict JSON verdict, and the orchestrator chains to the next provider when a provider's output cannot be parsed; if every provider fails, the message is still checked against the deterministic blocklist and accepted only if it passes (an explicit, logged degraded mode). Abusive content returns HTTP 422 and is never stored or broadcast.

## AI provider abstraction

`packages/ai` exposes one orchestrator with per-provider circuit breakers. Providers: Google Gemini (primary) and OpenRouter (fallback, per-task models); the chain order comes from `AI_PROVIDER_ORDER` so free-tier daily quotas can be respected without code changes. OpenRouter completions send `reasoning.enabled=false` because the free Nemotron models are reasoning-tuned and would otherwise spend the whole token budget on chain-of-thought and return empty content. Failures are classified (timeout, HTTP, quota, network, unusable output) and feed breakers; quota failures hold a circuit open for the server-advertised cooldown. Prompts are grounded by construction: commentary receives only ball facts, Ask the Match receives only a computed fact sheet, moderation receives only the message. Ask the Match additionally resolves common statistical questions deterministically from PostgreSQL before any model is consulted and refuses what the data cannot answer. All AI work is strictly asynchronous to the live path and budget-capped per day; when budgets or provider quotas are exhausted, commentary falls back to a factual template generator (clearly identified by its `engine` provider tag and no AI badge in the UI).

## Wicket push notifications

Push is genuine Web Push (RFC 8291 encryption with VAPID identity), not in-page notifications. The API exposes `GET /api/push/config` (public key), `POST /api/push/subscribe` and `POST /api/push/unsubscribe`; subscriptions are stored per user with a unique endpoint constraint. The browser subscribes through `PushManager` with the server public key and the service worker handles the `push` and `notificationclick` events, so wickets notify fans even when the tab is closed. When a wicket ball commits, the simulator enqueues a `krikbuzz-wicket-push` BullMQ job; the worker builds the notification text from the ball row only, sends through `web-push` in batches with a TTL, and prunes subscriptions that answer 404/410. Push delivery never runs on the request path and never blocks the ball broadcast.

## Background job processing

BullMQ queues (`COMMENTARY_QUEUE`, `SUMMARY_QUEUE`) process per-ball commentary jobs (batching up to five highlight deliveries per model call) and per-innings summary jobs, with a rate limiter, retries and failure logging. The outbox relay runs on its own interval. Nothing in the job pipeline can block ball generation or broadcast.

## Security

- Argon2id password hashing (19456 KiB, t=2, p=1) with constant-time verification.
- HS256 JWTs signed with a server-only secret; roles are read from the signed token, never from request bodies.
- Zod validation on every body and query string; request bodies capped at 32 KB.
- CORS restricted to configured origins; security headers via helmet.
- Rate limits: global per-IP API limit, stricter auth limits and the shared chat window.
- Admin endpoints authorized per request from the token's role claim.
- API keys only in server-side environments; nothing sensitive is ever exposed to the browser, logs, or git history.
- Raw SQL is limited to parameterized statements (the LISTEN registration uses a fixed channel constant).

## Failure recovery

| Failure | Behavior |
| --- | --- |
| AI provider down/over quota | Circuit opens, fallback provider serves, then the factual template engine; live feed unaffected |
| Redis outage | API keeps serving from PostgreSQL; outbox relay retries broadcasts; rate limiter returns 503 rather than failing open |
| Database blip | Simulator tick logs and retries next tick; sequence safety preserved by the transaction |
| Worker crash | Lock TTL expires; another worker acquires the lock and continues from persisted state |
| Client disconnects mid-stream | Reconnect with `since` recovers every missed ball in order |
| WebSocket flood / slow client | Per-IP caps, total caps and buffer-based termination protect the hub |

Graceful shutdown drains the hub, closes queues, releases the lock and disconnects Prisma on SIGTERM/SIGINT.

## Scaling strategy

The stateless API tier scales horizontally behind Railway; Redis pub/sub fans events across instances, and the shared rate limiter and BullMQ queues stay consistent. PostgreSQL LISTEN connections are bounded (one per instance). The measured hot path (50 concurrent sockets) runs at ~86 ms average delivery. Pushing toward 100,000 concurrent fans, the first bottlenecks appear in order: (1) per-instance socket buffers → add instances and let Redis fan-out carry cross-instance traffic; (2) Neon writes are single-region → move the simulator+database colocated and/or shard match traffic by match id onto separate databases (the design is per-match everywhere); (3) Neon connection limits → pgbouncer pooling, which the pooled URL already targets; (4) Redis single node → cluster mode or a dedicated pub/sub instance. This roadmap is architectural guidance; no 100k-user test has been executed.

## Deployment architecture

- **Vercel** hosts the Next.js production build (`rootDirectory: apps/web`). `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_WS_URL` point at the Railway service.
- **Railway** runs two services from the repository root: `api` (KRIKBUZZ_ROLE=api, HTTP + WebSocket, health-check on `/api/health`) and `worker` (KRIKBUZZ_ROLE=worker, simulator + queues + relay), built with Railpack, restart policy ON_FAILURE, region pinned near the database.
- **Neon** provides PostgreSQL (pooled URL for queries, direct URL for migrations and LISTEN). **Railway Redis** serves the private network for pub/sub, rate limiting, BullMQ and simulator coordination; it replaced the original Upstash instance whose free command quota was exhausted. **Vercel** serves the Next.js frontend from the `apps/web` root directory.
