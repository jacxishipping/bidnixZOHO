# Render Backend Deployment

Use Render for the long-running backend services and Vercel for the web frontend.
The backend is not a good fit for a Vercel serverless-only deployment because it
uses NestJS, Prisma/PostgreSQL, Redis-backed BullMQ queues, Socket.IO fan-out,
Browserless automation, scheduled jobs, and WebSocket upgrade handling.

## What this Blueprint creates

The root `render.yaml` defines the production backend stack:

- `jxbidding-browserless`: Render web service running `ghcr.io/browserless/chromium` for self-hosted Chromium/CDP sessions.
- `jxbidding-backend`: Docker web service built from `Dockerfile.backend`. It runs REST, Socket.IO, and Browserless viewer proxy traffic.
- `jxbidding-worker`: Docker background worker built from `Dockerfile.backend`. It runs BullMQ processors and scheduled jobs with `APP_ENTRY=worker`.
- `jxbidding-redis`: Render Key Value instance used by BullMQ, Socket.IO pub/sub, and idempotency/cache flows.

The backend uses an external Prisma/Postgres database URL supplied in the Render
dashboard. The backend container already runs `npx prisma migrate deploy` before
starting, through `docker/start-backend.sh`, so Render deploys apply pending
migrations against that configured database on startup.

The API and worker services both validate the shared database, JWT, encryption,
and Browserless env values at startup. Missing shared env values will fail fast.

## First deploy

1. Push this repo to GitHub/GitLab/Bitbucket.
2. In Render, create a new Blueprint from the repo and select `render.yaml`.
3. Before the first deploy finishes, fill the `sync: false` environment variables
   in the Render dashboard for both `jxbidding-backend` and `jxbidding-worker`:
   `DATABASE_URL`, `POSTGRES_URL`, `PRISMA_DATABASE_URL`, `JWT_SECRET`,
   `AUCTION_CREDENTIALS_ENCRYPTION_KEY`, `APP_BASE_URL`, `CORS_ORIGINS`, and
   `BROWSERLESS_TOKEN`. Then set `TOKEN` on `jxbidding-browserless` to the same
   value. Prefer a shared Render environment group for these values so services
   cannot drift.
4. Deploy the Blueprint.
5. Copy the backend public URL into Vercel:

```bash
NEXT_PUBLIC_API_URL="/api"
INTERNAL_API_URL="https://jxbidding-backend.onrender.com/api"
VIEWER_INTERNAL_API_URL="https://jxbidding-backend-viewer.onrender.com/api"
```

Replace the hostname with your actual Render service hostname or custom API
domain.

## Required Render dashboard values

Use `render.env.example` as a checklist for values that Render cannot safely
store in Git:

| Variable                                | Example                                             | Notes                                                                                               |
| --------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                          | `postgres://...`                                    | Required by Prisma and backend startup.                                                             |
| `POSTGRES_URL`                          | `postgres://...`                                    | Optional alias for platforms/tools that expect this name.                                           |
| `PRISMA_DATABASE_URL`                   | `postgres://...`                                    | Optional Prisma/Prisma Postgres alias.                                                              |
| `APP_BASE_URL`                          | `https://j-xbidding.vercel.app`                     | Used for backend-generated links and auth flows.                                                    |
| `CORS_ORIGINS`                          | `https://j-xbidding.vercel.app`                     | Add every Vercel/custom web origin that can call the API.                                           |
| `BROWSERLESS_URL`                       | `wss://jxbidding-browserless.onrender.com/chromium` | Self-hosted Browserless websocket endpoint. Keep the `/chromium` path (or `/stealth` if validated). |
| `BROWSERLESS_TOKEN`                     | secret                                              | Shared token used by backend/worker when connecting to Browserless.                                 |
| `BROWSERLESS_TIMEOUT_MS`                | `180000`                                            | Browserless session timeout in milliseconds.                                                        |
| `BROWSERLESS_STEALTH`                   | `false`                                             | Optional launch-object stealth flag. Prefer the `/stealth` URL path first.                          |
| `BROWSERLESS_BLOCK_ADS`                 | `true`                                              | Optional Browserless query flag to reduce noisy ads/trackers.                                       |
| `AUCTION_SYNC_WORKER_CONCURRENCY`       | `4`                                                 | BullMQ worker concurrency for account sync jobs. Increase carefully with Browserless `CONCURRENT`.  |
| `TOKEN` (browserless service)           | secret                                              | Set this on `jxbidding-browserless`; it must exactly match `BROWSERLESS_TOKEN`.                     |
| `OXYLABS_USERNAME` / `OXYLABS_PASSWORD` | optional                                            | Only needed if Oxylabs scraping is enabled.                                                         |
| `PROXY_*`                               | optional                                            | Only needed when upstream scraper proxying is enabled.                                              |
| `SENTRY_DSN`                            | optional                                            | Enables backend Sentry reporting.                                                                   |

## Generated and linked values

The Blueprint supplies these automatically:

- `REDIS_URL` from `jxbidding-redis`.

You must paste the database URL values and shared secrets into the Render dashboard manually for both
`jxbidding-backend` and `jxbidding-worker`, or attach the same shared Render environment group to both.
Do not commit real database credentials. Rotate/revoke leaked database credentials as soon as the
replacement values are deployed.

## Moving to Render Postgres later

When you are ready to leave the temporary external database, add a Render
Postgres database to the Blueprint and switch `DATABASE_URL` back to a
`fromDatabase` reference. Until then, the Blueprint intentionally avoids
creating a second Postgres database so the backend uses your existing Prisma
database.

## Browserless options

This blueprint now includes a self-hosted Browserless service on Render
(`jxbidding-browserless`). The backend and worker default to
`wss://jxbidding-browserless.onrender.com/chromium`. Keep
`BROWSERLESS_TOKEN` (backend/worker) and `TOKEN` (browserless service) identical.
The code appends `token`, `timeout`, `blockAds`, and a JSON `launch` parameter
to the websocket URL.

## Browserless health check

After the Blueprint deploys, verify these Render dashboard values are set:

- `jxbidding-browserless`: `TOKEN`, `CONCURRENT=2`, `QUEUED=10`, `TIMEOUT=180000`
- `jxbidding-backend`: `BROWSERLESS_URL=wss://jxbidding-browserless.onrender.com/chromium`, `BROWSERLESS_TOKEN=<same token>`
- `jxbidding-worker`: `BROWSERLESS_URL=wss://jxbidding-browserless.onrender.com/chromium`, `BROWSERLESS_TOKEN=<same token>`, `AUCTION_SYNC_WORKER_CONCURRENCY=4`

Run a direct Browserless probe:

```bash
curl "https://jxbidding-browserless.onrender.com/json/version?token=$BROWSERLESS_TOKEN"
```

Run backend readiness and topology smoke checks:

```bash
curl "https://jxbidding-backend.onrender.com/api/health/ready"

WEB_ORIGIN="https://j-xbidding.vercel.app" \
API_ORIGIN="https://jxbidding-backend.onrender.com" \
npm run smoke:prod-topology
```

Expected result: Browserless returns JSON metadata from `/json/version`, and the
topology smoke check reports backend readiness with Browserless dependency `ok`.

## Vercel connection

The Vercel frontend should stay in proxy mode:

```bash
NEXT_PUBLIC_API_URL="/api"
INTERNAL_API_URL="https://jxbidding-backend.onrender.com/api"
VIEWER_INTERNAL_API_URL="https://jxbidding-backend-viewer.onrender.com/api"
```

The backend must allow the Vercel origin:

```bash
APP_BASE_URL="https://j-xbidding.vercel.app"
CORS_ORIGINS="https://j-xbidding.vercel.app"
```

If you add a custom domain, add the exact custom web origin to both Render and
Vercel environment values.

## Production smoke check

After every topology change, run:

```bash
WEB_ORIGIN="https://j-xbidding.vercel.app" \
API_ORIGIN="https://jxbidding-backend.onrender.com" \
npm run smoke:prod-topology
```

This verifies the Vercel page, backend readiness, and Browserless health dependency before deeper authenticated live-viewer checks. If you later add a dedicated viewer service, include `VIEWER_ORIGIN="https://jxbidding-backend-viewer.onrender.com"`.

## Optional viewer scale-out

Only add a separate viewer service after the API and worker deploys are healthy. Each
additional service must receive the same `DATABASE_URL`, `JWT_SECRET`,
`AUCTION_CREDENTIALS_ENCRYPTION_KEY`, `APP_BASE_URL`, `CORS_ORIGINS`,
`BROWSERLESS_URL`, and `BROWSERLESS_TOKEN` values as `jxbidding-backend`.

Suggested role settings when you are ready:

- Viewer service: `APP_ENTRY=viewer`, `QUEUE_WORKERS_ENABLED=false`,
  `SCHEDULER_ENABLED=false`, `SKIP_STARTUP_MIGRATIONS=true`. Keep this
  single-instance unless you add sticky routing or external viewer-session state.

When the viewer service exists, set this in Vercel:

```bash
VIEWER_INTERNAL_API_URL="https://jxbidding-backend-viewer.onrender.com/api"
```
