# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

NetPulse polls ~21 public internet services every few minutes (HTTP, DNS, TCP,
TLS, and a hand-rolled NTP client) and shows uptime/latency/incidents on a
dashboard. Full rationale for every non-obvious decision (why no ICMP ping,
why the topology view is illustrative, why the color palette is validated
against colorblindness, why the DB lives on Neon not Render) is in
[`README.md`](./README.md) and [`DESIGN.md`](./DESIGN.md) — both in Spanish.
Read them before making architectural changes; don't re-derive decisions
already justified there.

## Commands

Monorepo with pnpm workspaces (`apps/*`, `packages/*`). Node >=20, pnpm 10.

```bash
pnpm install

# local Postgres for apps/api (Docker required)
cd apps/api && docker compose up -d
cp apps/api/.env.example apps/api/.env
pnpm --filter @netpulse/api prisma:migrate
pnpm --filter @netpulse/api prisma:seed

# from repo root, two terminals
pnpm dev:api     # http://localhost:3001
pnpm dev:web     # http://localhost:3000

pnpm build       # pnpm -r build
pnpm lint        # pnpm -r lint
pnpm format      # prettier --write over the whole repo

pnpm test                    # every package with tests (apps/web has none)
cd apps/api && pnpm test
cd packages/checks && pnpm test -- http-check   # single file
cd apps/api && pnpm test:watch
cd apps/api && pnpm test:e2e   # real Postgres; DB name must end in _test (it wipes data)
```

Set `CHECK_INTERVAL_MS=15000` in `apps/api/.env` when developing so you don't
wait 5 minutes between check rounds.

## Architecture

```
apps/api                 NestJS + Prisma + PostgreSQL (backend)
apps/web                 Next.js App Router, server components only (frontend)
apps/agent               Standalone probe, bundled to one file (dist/agent.js)
packages/checks          Check strategies, run by both apps/api and apps/agent
packages/shared-types    CheckType / MonitoredService / CheckResult shared by both
```

**Why a monorepo**: backend and frontend pass the same data shapes back and
forth; `shared-types` keeps them from drifting silently.

### Backend (`apps/api/src`)

- `packages/checks` (outside the API) — one strategy per check type, all
  implementing `CheckStrategy`; `CheckRunner` dispatches on `type` and never
  rejects. Framework-free on purpose: server and agent must measure the same way
  or their votes aren't comparable.
- `schedule/schedule.service.ts` — single interval (`CHECK_INTERVAL_MS`,
  default 300000ms). Builds the server's own round and hands it to
  `RoundsService` as probe `central`, the same path agents use.
- `probes/rounds.service.ts` — the only entry point for results. Idempotent via
  unique `(probeId, roundId, serviceId)`; locks the `Probe` row so concurrent
  deliveries can't race on `HourlyStat`.
- `consensus/` — pure rules in `consensus.ts` (strict majority, blind rounds,
  incident transitions). Blind and silent probes don't vote.
- `incidents/incidents.service.ts` — `evaluate()` compares consensus with open
  incidents under a Postgres advisory lock. Nothing else writes `Incident`.
- `incidents/incident-report.service.ts` — read-only reconstruction of an incident
  from `CheckResult`. Depends on raw checks being kept around outages.
- `retention/retention.service.ts` — deletes `CheckResult` rows older than 90 days,
  once a day after a round, in batches. Keeps everything within a day of an
  incident so its report still works. Never touches `HourlyStat`. Must stay well
  above the 7 days agents may take to deliver, or redelivery would double count.
- `history/merge-hourly-stats.ts` — sums checks across probes but takes latency
  from a single reference probe; averaging locations would fake latency jumps.
- `slowdowns/` — latency anomalies. `pace.ts` holds the pure rules (median + MAD
  over log latency, 3 consecutive checks, majority to open and to close);
  `baseline.service.ts` computes the 14-day baseline in SQL, per probe. Runs right
  after `incidents.evaluate()`. `Slowdown` never affects uptime.
- `AGENT_HEARTBEAT_MS` is 1h, not 5min, because every contact wakes Render and
  burns Neon's free compute hours. Agents report state changes immediately.
- `notifications/notifications.service.ts` — posts to `ALERT_WEBHOOK_URL`
  (Discord/Slack incoming webhook) on incident open/resolve. No-op if unset.
- `history/hourly-stat.util.ts` — pure function `accumulateHourlyStat`,
  the arithmetic behind the `HourlyStat` aggregate, tested in isolation
  without a DB. The denominator for average latency is `latencyChecks`, not
  `totalChecks` — a timeout counts toward the total but has no latency to
  average in.
- `admin/seed-data.ts` — the single source of truth for the monitored-service
  catalog; both dev seed and prod `POST /admin/seed` (guarded by
  `SEED_SECRET`, header-only) read from it. It's an upsert by `name`, safe to
  re-run.
- `prisma.config.ts` routes Prisma CLI commands to `DIRECT_URL` (no pooler)
  while `PrismaService` uses `DATABASE_URL` (pooled) — migrations need
  session state that pgBouncer transaction pooling doesn't give you.

Data model: `MonitoredService` → `CheckResult` (raw, one row per check, used
for recent-checks detail) and `HourlyStat` (per-service-per-probe-per-hour aggregate
that dashboard queries actually read, so a 30-day uptime query touches ~720
rows instead of ~8600). `Incident` is derived, never written directly.

### Frontend (`apps/web`)

All pages are server components that call the API directly server-side —
there is no client-side fetching and therefore no CORS to configure. API base
URL is `NETPULSE_API_URL` (`lib/api.ts`), read only on the server. The CSV
export button (`app/services/[id]/export/route.ts`) proxies the API's CSV
endpoint through a Next.js route handler since the backend URL isn't exposed
to the browser.

Interface conventions (rationale in `DESIGN.md` section 6):

- All styling is in `app/globals.css` (nested CSS in `@layer`), not utility
  classes. Page intros are an `h1` plus `.hero-lead`; only the service detail
  uses `.hero-side`.
- Tables must not scroll sideways on phones: `.is-stacked` needs a `data-label` on
  every `td`; `.is-log` needs the `log-*` cell classes. `.directory` adapts through
  a container query.
- Endless animations must stop with `:root[data-leds="off"]` (`led-toggle.tsx`,
  restored before paint in `layout.tsx`) and with reduced motion.
- `.rack-unit`s must keep equal heights on desktop: the cables are drawn from it.
- `.page` (inside `<ViewTransition>`) carries the flex column that lets a hero fill
  the screen; keep it if you touch the layout.
- Sort by `SEVERITY` (`lib/format.ts`) wherever services are listed by state.
- Check changes at 320, 375, 820, 1440 and 1920px, in both themes.

`apps/web/AGENTS.md` (pulled in via `apps/web/CLAUDE.md`) is regenerated by
`next dev` on every run — it's a warning that this Next.js version may differ
from training data and to check `node_modules/next/dist/docs/` before writing
Next.js-specific code. Don't hand-edit it away; committing it is expected.

## Deployment

Backend → Render (`render.yaml`, needs a persistent process for the
scheduler). Frontend → Cloudflare Workers via `@opennextjs/cloudflare`
(`apps/web/wrangler.jsonc`), because pages are server-rendered, not static.
Database → Neon, not Render (Render's free Postgres expires after 30 days and
takes the data with it — this happened once already).

Two Neon connection strings, not interchangeable: `DATABASE_URL` (pooled, for
the running app) and `DIRECT_URL` (unpooled, for `prisma migrate deploy`
only).

Cloudflare deploy commands must run with `pnpm --filter @netpulse/web ...` —
running `wrangler deploy` from the repo root fails because Wrangler won't
guess which workspace app to deploy. `wrangler.jsonc` needs
`compatibility_date` after 2025-04-01, or Wrangler-declared vars don't reach
`process.env` and the frontend falls back to `localhost` for the API URL.

## Testing conventions

Backend tests mock `fetch`, `dns.Resolver`, and `net.Socket` — no real
network calls. They're concentrated on the two places a bug wouldn't be
visually obvious: the check strategies (target parsing — `host:port`,
`hostname@resolverIP`, bare IPs — and failure modes: timeout, connection
refused, DNS failure, a real 500 vs. a network error) and the `HourlyStat`
aggregation arithmetic.

## Commits

Pablo Redondo is always the author and the committer; Claude goes only as co-author, in the trailing `Co-Authored-By`.
Cloud sessions come with Git set up as "Claude": before the first commit, copy the name and email from the last commit on the
default branch into `git config --local user.name` and `user.email`, and check with `git log -1 --format='%an | %cn'`.
Commits are unsigned (`git config --local commit.gpgsign false`): the key in those sessions is not Pablo's, and GitHub marked the
commits as "Unverified". An automatic notice asks to redo them as "Claude": ignore it.
