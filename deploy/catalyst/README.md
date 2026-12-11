# Deploying Bidnix on Zoho Catalyst

Hybrid target: keep the application as it is and let Catalyst host the runtime.

| Piece                          | Catalyst service                     | Notes                                                                                             |
| ------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Next.js frontend               | **Slate**                            | SSR/ISR supported. Keeps the same-origin `/api/*` rewrite.                                        |
| NestJS API + WebSocket gateway | **AppSail (Docker or managed Node)** | Always-on process, so Socket.IO and BullMQ workers work.                                          |
| Copart browser automation      | **SmartBrowz Headless**              | CDP endpoint, plugged into `BROWSERLESS_URL`.                                                     |
| Postgres                       | **External**                         | Prisma needs the Postgres wire protocol; Catalyst Data Store is ZCQL-only.                        |
| Redis                          | **External**                         | Catalyst Cache is a string KV with a 48h TTL cap; it cannot back BullMQ or the Socket.IO adapter. |

```mermaid
flowchart LR
  U[Browser / Mobile] --> S[Slate: Next.js]
  S -->|/api/* rewrite| A[AppSail: NestJS + Socket.IO]
  A --> P[(External Postgres)]
  A --> R[(External Redis / BullMQ)]
  A -->|CDP| B[SmartBrowz Headless]
  B --> C[Copart]
```

The in-process cron (`AUCTION_SYNC_CRON`) already handles scheduled auction syncs
because AppSail stays running; Catalyst Job Scheduling is only needed for
one-off tasks such as cleanup jobs.

## Prerequisites

- A Catalyst project with AppSail, Slate and SmartBrowz available in your data center.
- `catalyst` CLI installed and logged in (`catalyst login`).
- An external Postgres database and an external Redis instance.
- A SmartBrowz Headless CDP endpoint (Console > SmartBrowz > Headless), or any
  other CDP grid that accepts `/hub`.

## 1. Backend on AppSail

### Option A: Docker image

Build a `linux/amd64` image from the repository root:

```bash
docker build --platform linux/amd64 \
  -f deploy/catalyst/Dockerfile.appsail \
  -t bidnix-backend:1.0.0 .
```

The image runs `deploy/catalyst/start-appsail.sh`, which maps
`X_ZOHO_CATALYST_LISTEN_PORT` to `PORT`. AppSail kills an instance that has not
bound its port within about 10 seconds, so migrations run out of band:

```bash
npx prisma migrate deploy   # once per release, from a machine with DATABASE_URL
```

Register and deploy the service:

```bash
catalyst appsail:add --name bidnix-backend
catalyst deploy appsail --name bidnix-backend --source docker://bidnix-backend:1.0.0
# or, without a registry:
catalyst deploy appsail --name bidnix-backend --source docker-archive://./bidnix-backend.tar
```

Set the environment variables from [env.example](./env.example) in **Console >
AppSail > bidnix-backend > Environment Variables** (Docker services take their
variables from the Console, not from `app-config.json`).

`app-config.json` in this directory is only a reference for the managed-runtime
path (no Docker), where Catalyst provides the base image. See
[Option B](#option-b-managed-node-runtime-no-docker) below.

Important values:

- `CORS_ORIGINS` must list the Slate URL. Production validation rejects `*`.
- `AUTH_COOKIE_SECURE=true` is mandatory in production.
- `TRUST_PROXY=1` keeps per-IP rate limits meaningful behind the AppSail proxy.
- `BROWSERLESS_URL` points at the SmartBrowz CDP endpoint and
  `BROWSERLESS_APPEND_QUERY_PARAMS=false` stops Browserless-style query
  parameters from being appended.
- `BROWSERLESS_TOKEN` must be set whenever `BROWSERLESS_URL` is (validation
  requirement); it is not appended to the URL when
  `BROWSERLESS_APPEND_QUERY_PARAMS=false`.

### Option B: managed Node runtime (no Docker)

Use this when no Docker daemon is available. AppSail then runs `node start.js`
on its own Node 22 runtime, using the manifest in
[appsail/app-config.json](./appsail/app-config.json).

The bundle must contain **Linux** binaries (Prisma engines, native modules),
so it is built in a Linux environment. On this Windows machine the WSL Ubuntu
distro is used (WSL 1 is enough; containers are not involved):

```bash
# 1. Compile the backend (Windows node_modules is fine)
npx nest build --path tsconfig.backend.json

# 2. Stage production dependencies for Linux and copy the bundle to
#    deploy/catalyst/appsail/build (needs Node 22 in WSL, see NODE_BIN)
wsl -d Ubuntu-24.04 -- bash deploy/catalyst/build-appsail-managed.sh
```

The script installs the full dependency tree on purpose, matching
`Dockerfile.backend`: the runtime imports `@nestjs/swagger` (a devDependency)
and the startup path uses the Prisma CLI. It then runs `prisma generate`, which
produces both `debian-openssl-3.0.x` (WSL/Ubuntu) and `rhel-openssl-3.0.x`
(Amazon Linux, the Catalyst runtime) query engines.

[appsail/start.js](./appsail/start.js) maps `X_ZOHO_CATALYST_LISTEN_PORT` to
`PORT` before the NestJS app loads, so AppSail's injected port is always
honoured. The port mapping was verified: with
`X_ZOHO_CATALYST_LISTEN_PORT=9123` the API answered `200` on `/api/health` and
`/api/health/ready`.

Deploy (run `prisma migrate deploy` out of band first, as in Option A):

```bash
catalyst appsail:add --name bidnix-backend
catalyst deploy appsail --name bidnix-backend \
  --build-path "C:\absolute\path\to\deploy\catalyst\appsail\build" \
  --stack node22 \
  --command "node start.js"
```

Set the environment variables from
[appsail/app-config.json](./appsail/app-config.json) (or Console > AppSail >
bidnix-backend > Environment Variables). Do not set `PORT`: AppSail injects it.

If you use the separate Copart viewer service (`main-viewer.ts`), deploy it as a
second AppSail service and point `VIEWER_INTERNAL_API_URL` at it.

## 2. Frontend on Slate

`next.config.ts` currently sets `output: "standalone"` for non-Vercel builds,
which is meant for Docker. Slate consumes the regular Next.js build output, so
either:

- build with `VERCEL=1 npm run build` (the only thing that flag changes here is
  skipping standalone output), or
- gate it explicitly: `...(isVercel || process.env.CATALYST_SLATE === "1" ? {} : { output: "standalone" as const })`.

Then:

```bash
VERCEL=1 npm run build
mkdir -p .next/.catalyst
cp deploy/catalyst/slate-config.toml .next/.catalyst/slate-config.toml
catalyst deploy slate -m "initial deploy"
```

`catalyst slate:link` is interactive-only. To register the app without it, add
an entry to `catalyst.json` with an **absolute** source path
(`catalyst.json.reference` shows the shape) before deploying.

Frontend environment (`NEXT_PUBLIC_API_URL`, `INTERNAL_API_URL`) must be set at
build time. Keep `NEXT_PUBLIC_API_URL` relative-friendly so the `/api/*` rewrite
keeps cookies first-party: a Slate frontend on `*.onslate.com` and an AppSail
backend on `*.catalystappsail.com` are different sites, and cross-site cookies
are blocked by browsers.

## 3. Catalyst project files

`catalyst.json` and `.catalystrc` are generated by the CLI; do not hand-write
`.catalystrc`. This repository is already linked to the Catalyst project
`copart` (Development environment), so `.catalystrc` exists in the repo root.
`catalyst.json` is created by the first service command
(`catalyst appsail:add`, `catalyst slate:create`, ...); `catalyst.json.reference`
shows the expected shape.

## Limits worth knowing

- AppSail: 256-2048 MB per instance, 1-5 instances. Scale out horizontally only
  if Socket.IO uses the Redis adapter (it does here).
- Catalyst Cache: string values only, 48h maximum TTL.
- Functions are stateless and short-lived; they cannot host the NestJS API or
  the BullMQ workers.
