# Render Backend Deployment

Use Render for the long-running backend services and Vercel for the web frontend.
The backend is not a good fit for a Vercel serverless-only deployment because it
uses NestJS, Prisma/PostgreSQL, Redis-backed BullMQ queues, Socket.IO fan-out,
Browserless automation, scheduled jobs, and WebSocket upgrade handling.

## What this Blueprint creates

The root `render.yaml` defines the safe production default:

- `jxbidding-backend`: Docker web service built from `Dockerfile.backend`. It runs REST, Socket.IO, BullMQ processors, scheduled jobs, and Browserless viewer proxy traffic in one process so existing backend env values are not accidentally split across new services.
- `jxbidding-redis`: Render Key Value instance used by BullMQ, Socket.IO pub/sub, and idempotency/cache flows.

The backend uses an external Prisma/Postgres database URL supplied in the Render
dashboard. The backend container already runs `npx prisma migrate deploy` before
starting, through `docker/start-backend.sh`, so Render deploys apply pending
migrations against that configured database on startup.

> Optional scale-out: the Docker image still supports `APP_ENTRY=viewer` and
> `APP_ENTRY=worker`, but do not add those Render services until the shared
> database, JWT, encryption, CORS, and Browserless env values have been copied
> into them. Missing shared env values will fail fast at startup.

## First deploy

1. Push this repo to GitHub/GitLab/Bitbucket.
2. In Render, create a new Blueprint from the repo and select `render.yaml`.
3. Before the first deploy finishes, fill the `sync: false` environment variables
   in the Render dashboard for `jxbidding-backend`: `DATABASE_URL`,
   `POSTGRES_URL`, `PRISMA_DATABASE_URL`, `JWT_SECRET`,
   `AUCTION_CREDENTIALS_ENCRYPTION_KEY`, `BROWSERLESS_URL`, and
   `BROWSERLESS_TOKEN`.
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

| Variable                                | Example                                       | Notes                                                                                       |
| --------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                          | `postgres://...`                              | Required by Prisma and backend startup.                                                     |
| `POSTGRES_URL`                          | `postgres://...`                              | Optional alias for platforms/tools that expect this name.                                   |
| `PRISMA_DATABASE_URL`                   | `postgres://...`                              | Optional Prisma/Prisma Postgres alias.                                                      |
| `APP_BASE_URL`                          | `https://j-xbidding.vercel.app`               | Used for backend-generated links and auth flows.                                            |
| `CORS_ORIGINS`                          | `https://j-xbidding.vercel.app`               | Add every Vercel/custom web origin that can call the API.                                   |
| `BROWSERLESS_URL`                       | `wss://production-sfo.browserless.io/stealth` | Browserless.io websocket endpoint. Test default and stealth paths for Copart.               |
| `BROWSERLESS_TOKEN`                     | secret                                        | Required when Browserless is token-protected.                                               |
| `BROWSERLESS_TIMEOUT_MS`                | `900000`                                      | Browserless.io BaaS defaults to 60s; set a live-viewer-safe timeout within your plan limit. |
| `BROWSERLESS_STEALTH`                   | `false`                                       | Optional launch-object stealth flag. Prefer the `/stealth` URL path first.                  |
| `BROWSERLESS_BLOCK_ADS`                 | `true`                                        | Optional Browserless query flag to reduce noisy ads/trackers.                               |
| `OXYLABS_USERNAME` / `OXYLABS_PASSWORD` | optional                                      | Only needed if Oxylabs scraping is enabled.                                                 |
| `PROXY_*`                               | optional                                      | Only needed when upstream scraper proxying is enabled.                                      |
| `SENTRY_DSN`                            | optional                                      | Enables backend Sentry reporting.                                                           |

## Generated and linked values

The Blueprint supplies these automatically:

- `REDIS_URL` from `jxbidding-redis`.

You must paste the database URL values and shared secrets into the Render dashboard manually. Do not
commit real database credentials. Rotate/revoke leaked database credentials as
soon as the replacement values are deployed.

## Moving to Render Postgres later

When you are ready to leave the temporary external database, add a Render
Postgres database to the Blueprint and switch `DATABASE_URL` back to a
`fromDatabase` reference. Until then, the Blueprint intentionally avoids
creating a second Postgres database so the backend uses your existing Prisma
database.

## Browserless options

Use Browserless.io BaaS v2 as the managed Chromium provider and paste its websocket URL
and token into all Render roles. Browserless BaaS uses Puppeteer over a websocket
URL such as `wss://production-sfo.browserless.io?token=...`; endpoint paths select
the browser (`/chromium`, `/chrome`) or stealth mode (`/stealth`,
`/chromium/stealth`, `/chrome/stealth`). The code appends `token`, `timeout`,
`blockAds`, and a JSON `launch` parameter, so configure `BROWSERLESS_URL` as the
base websocket endpoint without a token, for example
`wss://production-sfo.browserless.io/stealth`. Set `BROWSERLESS_TIMEOUT_MS` to a
value supported by your Browserless.io plan; the live viewer defaults to 15 minutes.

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

## Optional viewer/worker scale-out

Only add separate Render services after the single-service deploy is healthy. Each
additional service must receive the same `DATABASE_URL`, `JWT_SECRET`,
`AUCTION_CREDENTIALS_ENCRYPTION_KEY`, `APP_BASE_URL`, `CORS_ORIGINS`,
`BROWSERLESS_URL`, and `BROWSERLESS_TOKEN` values as `jxbidding-backend`.

Suggested role settings when you are ready:

- API service: `APP_ENTRY=backend`, `QUEUE_WORKERS_ENABLED=false`,
  `SCHEDULER_ENABLED=false`.
- Viewer service: `APP_ENTRY=viewer`, `QUEUE_WORKERS_ENABLED=false`,
  `SCHEDULER_ENABLED=false`, `SKIP_STARTUP_MIGRATIONS=true`. Keep this
  single-instance unless you add sticky routing or external viewer-session state.
- Worker service: `APP_ENTRY=worker`, `QUEUE_WORKERS_ENABLED=true`,
  `SCHEDULER_ENABLED=true`, `SKIP_STARTUP_MIGRATIONS=true`.

When the viewer service exists, set this in Vercel:

```bash
VIEWER_INTERNAL_API_URL="https://jxbidding-backend-viewer.onrender.com/api"
```
