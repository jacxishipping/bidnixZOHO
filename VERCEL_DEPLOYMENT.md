# Vercel Web Deployment

This repository can be deployed to Vercel as the **web frontend only**. The
NestJS API, PostgreSQL, Redis, Browserless, queues, and mobile/Electron live-lane
surfaces should stay on a separate backend host.

## What Vercel serves

- Next.js web app from `components/app` (copied to `app` during `npm run build`).
- Static assets and frontend route rendering.
- Optional `/api/*` proxy rewrites to the external NestJS backend.

## Required Vercel project settings

Use the project root as the Vercel root directory and keep these commands:

```bash
npm ci --ignore-scripts
npm run build
```

The committed `vercel.json` sets those commands for you.

## Environment variables

Copy `vercel.env.example` into the Vercel dashboard and replace placeholders:

| Variable                                            | Required                            | Purpose                                                                                                                            |
| --------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`                               | Yes                                 | Browser API base. Use `/api` when Vercel should proxy to the backend.                                                              |
| `INTERNAL_API_URL`                                  | Yes when `NEXT_PUBLIC_API_URL=/api` | Absolute backend API origin including `/api`, for example `https://jxbidding-backend.onrender.com/api`.                            |
| `VIEWER_INTERNAL_API_URL`                           | Optional                            | Dedicated Render viewer origin including `/api`; set only after creating a viewer service with the same shared backend env values. |
| `NEXT_PUBLIC_WEB_URL`                               | Recommended                         | Public Vercel web origin for links/redirects.                                                                                      |
| `SENTRY_DSN`                                        | Optional                            | Client-side Sentry reporting.                                                                                                      |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Optional                            | Source-map upload during Vercel builds.                                                                                            |

## Backend requirements

Your external NestJS backend must allow the Vercel site origin in CORS. Set the
backend environment similar to:

```bash
APP_BASE_URL="https://j-xbidding.vercel.app"
CORS_ORIGINS="https://j-xbidding.vercel.app"
```

If you use a custom production domain, add that exact domain as well.

## API routing modes

### Recommended: Vercel proxy mode

```bash
NEXT_PUBLIC_API_URL="/api"
INTERNAL_API_URL="https://jxbidding-backend.onrender.com/api"
VIEWER_INTERNAL_API_URL="https://jxbidding-backend-viewer.onrender.com/api"
```

The browser calls `/api/...` on the Vercel domain, and Vercel rewrites normal API
traffic to the backend. Browserless viewer paths are also handled by the backend
by default; they are rewritten to `VIEWER_INTERNAL_API_URL` first only when that
optional variable is set. This avoids exposing a separate API origin to frontend
code and keeps cookies same-site from the browser perspective.

### Direct API mode

```bash
NEXT_PUBLIC_API_URL="https://jxbidding-backend.onrender.com/api"
# INTERNAL_API_URL can be omitted.
```

The browser calls the backend directly. Make sure backend CORS and cookie
settings allow the Vercel origin.

## Recommended backend host

Use Render for the NestJS backend. This repo includes `render.yaml`,
`render.env.example`, and `RENDER_DEPLOYMENT.md` for the backend side. After the
Render service is live, set Vercel proxy mode to your Render API URL:

```bash
NEXT_PUBLIC_API_URL="/api"
INTERNAL_API_URL="https://jxbidding-backend.onrender.com/api"
VIEWER_INTERNAL_API_URL="https://jxbidding-backend-viewer.onrender.com/api"
```

## Notes

- Vercel builds skip install scripts (`npm ci --ignore-scripts`) because the web
  frontend does not need Prisma client generation or Husky setup.
- `next.config.ts` disables `output: 'standalone'` on Vercel so Vercel can use
  its native Next.js runtime. Docker/self-hosted builds still use standalone
  output.
- The removed web Live Lanes pages are not part of the Vercel frontend. Keep
  live-lane support on mobile now and Electron later.
