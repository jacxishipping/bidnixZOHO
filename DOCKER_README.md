# Docker Setup Guide (Single Image)

This project now supports a single Docker image that contains PostgreSQL, NestJS backend, and Next.js frontend in one container.

## Included Files

- `Dockerfile` - Builds one all-in-one image
- `docker/start-all-in-one.sh` - Boots PostgreSQL, runs Prisma migrations, starts backend + frontend
- `docker-compose.yml` - Runs only one `app` service using the same image
- `.dockerignore` - Excludes unnecessary files from build context
- `.env.docker` - Example environment values

## Quick Start (One Container)

### 1. Build image

```bash
docker build -t jxbidding-all-in-one:latest .
```

### 2. Run image

```bash
docker run -d \
   --name jxbidding_all_in_one \
   --env-file .env.docker \
   -p 3000:3000 \
   -p 4000:4000 \
   -p 5432:5432 \
   -v jxbidding_pgdata:/var/lib/postgresql/data \
   jxbidding-all-in-one:latest
```

### 3. Access services

- Frontend: http://localhost:3000
- Backend API: http://localhost:4000/api
- PostgreSQL: localhost:5432

## Using Docker Compose

```bash
docker compose up -d --build
docker compose logs -f app
docker compose down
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

## Run on Other Computers

Option 1: Build directly on target machine.

```bash
docker build -t jxbidding-all-in-one:latest .
```

Option 2: Export/import image file.

```bash
# On source machine
docker save jxbidding-all-in-one:latest -o jxbidding-all-in-one.tar

# On target machine
docker load -i jxbidding-all-in-one.tar
docker run -d --name jxbidding_all_in_one --env-file .env.docker -p 3000:3000 -p 4000:4000 -p 5432:5432 -v jxbidding_pgdata:/var/lib/postgresql/data jxbidding-all-in-one:latest
```

## Required Environment Variables

- `JWT_SECRET` - REQUIRED
- `AUCTION_CREDENTIALS_ENCRYPTION_KEY` - REQUIRED

Useful defaults (already supported):

- `PORT=4000`
- `FRONTEND_PORT=3000`
- `DB_USER=postgres`
- `DB_PASSWORD=postgres`
- `DB_NAME=auction_management`
- `DB_PORT=5432`
- `NEXT_PUBLIC_API_URL=http://localhost:4000/api`

## Notes

- On first start, PostgreSQL initializes automatically.
- Prisma migrations are applied automatically at container startup.
- Database data persists in `/var/lib/postgresql/data` when a Docker volume is attached.
