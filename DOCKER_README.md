# Docker Setup Guide

This project supports a multi-service Docker setup with separate containers for PostgreSQL, Redis, Browserless, the NestJS backend, and the Next.js frontend.

## Included Files

- `Dockerfile.frontend` - Builds the Next.js frontend image
- `Dockerfile.backend` - Builds the NestJS backend image
- `docker/start-backend.sh` - Starts the compiled NestJS backend from the detected build output path
- `docker-compose.yml` - Runs PostgreSQL, Redis, Browserless, backend, and frontend together
- `.dockerignore` - Excludes unnecessary files from build context
- `.env.docker.example` - Docker-specific environment template

## Quick Start

### 1. Create the Docker env file

```bash
cp .env.docker.example .env.docker
```

Edit `.env.docker` if you need non-default credentials, API URLs, bind hosts, or secrets.
For local Docker use, set `APP_BASE_URL` and `CORS_ORIGINS` to the local web origin. Production deployment uses [GCLOUD_UBUNTU_DEPLOYMENT.md](GCLOUD_UBUNTU_DEPLOYMENT.md). To put only the Nest HTTP API on AWS Lambda, see [AWS_LAMBDA_DEPLOYMENT.md](AWS_LAMBDA_DEPLOYMENT.md).

### 2. Build and start the stack

```bash
docker compose --env-file .env.docker up -d --build
```

### 3. Access services

- Frontend: http://localhost:3000
- Backend API: http://localhost:4000/api
- PostgreSQL: localhost:5432
- Redis: localhost:6379
- Browserless: http://localhost:3100

### 4. Inspect and stop

```bash
docker compose --env-file .env.docker logs -f backend frontend
docker compose --env-file .env.docker down
```

## Using Docker Redis And Browserless With Host Web + Backend

If you want to run the Next.js frontend and NestJS backend on your machine, but keep Redis and Browserless in Docker, start only those dependency services:

```bash
docker compose up -d redis browserless
```

Use these local environment values for the host-side app processes:

- `NEXT_PUBLIC_API_URL=http://localhost:4000/api`
- `REDIS_URL=redis://localhost:6379`
- `BROWSERLESS_URL=ws://localhost:3100`
- `BROWSERLESS_TOKEN=jxbidding-scraper`

Why `3100`:

- The Browserless container listens on port `3000` internally.
- `docker-compose.yml` publishes that container port to host port `3100`.
- A backend running on your machine must therefore connect to `ws://localhost:3100`, not `ws://localhost:3000`.

## Service Notes

- The frontend image receives `NEXT_PUBLIC_API_URL` as a Docker build argument because Next.js inlines public env vars during `next build`.
- The backend container connects to the Compose PostgreSQL service by default using `postgresql://postgres:postgres@postgres:5432/auction_management?schema=public`.
- If you need the backend container to use an external database, set `DOCKER_DATABASE_URL` in `.env.docker`. This avoids accidentally leaking a host-side `DATABASE_URL` like `localhost:5432` into the container.
- Backend readiness is exposed at `/api/health/ready`; liveness is exposed at `/api/health/live`.
- The current Docker-validated Copart flow runs with `SCRAPER_USE_PROXY=false`, so Browserless connects directly without an upstream proxy.
- If your host repo already contains a `.env`, prefer `docker compose --env-file .env.docker ...` so Docker uses the Docker-specific values instead of host-local ones.
- The compose file binds frontend, backend, and Browserless to `127.0.0.1` by default. Set `FRONTEND_BIND_HOST`, `BACKEND_BIND_HOST`, or `BROWSERLESS_BIND_HOST` to `0.0.0.0` only if you explicitly need external access.

## Required Environment Variables

- `JWT_SECRET` - REQUIRED
- `AUCTION_CREDENTIALS_ENCRYPTION_KEY` - REQUIRED

Useful defaults (already supported):

- `PORT=4000`
- `DB_USER=postgres`
- `DB_PASSWORD=postgres`
- `DB_NAME=auction_management`
- `DB_PORT=5432`
- `NEXT_PUBLIC_API_URL=http://localhost:4000/api`

## Notes

- On first start, PostgreSQL initializes automatically.
- Database data persists in the `postgres_data` Docker volume.
- Redis data persists in the `redis_data` Docker volume.
