# Bidnix

Auction-management platform for Copart vehicles: a Next.js web console, a
NestJS API with Prisma/PostgreSQL persistence and BullMQ/Redis automation, plus
Expo (mobile) and Electron (desktop) clients.

## Stack

| Area     | Technology                                                                 |
| -------- | -------------------------------------------------------------------------- |
| Web      | Next.js 16, React 19, Tailwind CSS                                          |
| API      | NestJS 11, Prisma 6, PostgreSQL, Passport/JWT, Socket.IO                    |
| Jobs     | BullMQ + Redis, NestJS Schedule                                            |
| Mobile   | Expo / React Native                                                         |
| Desktop  | Electron + electron-builder                                                 |
| Tooling  | TypeScript, ESLint, Prettier, Jest, Husky                                    |

## Repository layout

| Path            | Contents                                                                  |
| --------------- | ------------------------------------------------------------------------- |
| `app/`          | Next.js routes and pages                                                  |
| `components/`   | Shared React components                                                   |
| `src/`          | NestJS backend (modules, auth, Prisma, queue processors, Copart automation) |
| `prisma/`       | Schema, migrations and backfill scripts                                   |
| `shared/`       | Types and the generated API contract (`shared/api-client`)                 |
| `mobile/`       | Expo app                                                                  |
| `desktop/`      | Electron shell                                                            |
| `scripts/`      | Tooling, smoke tests, contract generation, quality ratchets                |
| `docs/`         | Testing, code-quality and BidManager design notes                          |
| `aws/`, `k8s/`, `docker/` | Deployment assets                                                 |

## Prerequisites

- Node.js 20+
- PostgreSQL 15+ (or use `docker-compose.yml`)
- Redis (required for queues and live bidding)
- Optional: Docker, Browserless, an Oxylabs account for Copart scraping

## Getting started

```bash
npm install                       # also runs prisma generate
cp .env.example .env              # fill in DATABASE_URL, JWT_SECRET, AUCTION_CREDENTIALS_ENCRYPTION_KEY
npm run prisma:migrate:dev         # apply migrations
npm run dev:all                   # Next.js on :3000 and NestJS on :4000
```

The API exposes Swagger at `http://localhost:4000/api/docs` (JSON at
`/api/docs-json`).

Docker is also supported:

```bash
docker compose up --build
```

## Common commands

| Command                        | Purpose                                              |
| ------------------------------ | ---------------------------------------------------- |
| `npm run dev`                  | Start the Next.js frontend                           |
| `npm run backend:dev`          | Start the NestJS API in watch mode                   |
| `npm run dev:all`              | Run frontend and backend together                   |
| `npm run build`                | Production build of the frontend                    |
| `npm run backend:build`        | Production build of the backend                     |
| `npm run typecheck`            | Type-check frontend and backend                     |
| `npm run lint`                 | ESLint                                              |
| `npm run lint:any`             | Enforce the explicit-`any` budget                    |
| `npm test`                     | Unit/integration tests (Jest)                        |
| `npm run test:critical-paths`  | Auth and watchlist critical-path tests               |
| `npm run api:spec`             | Regenerate the OpenAPI contract                     |
| `npm run api:contract:check`   | Fail if the checked-in contract is stale            |
| `npm run format`               | Prettier write                                      |

## Quality guardrails

See [docs/code-quality.md](docs/code-quality.md) for the explicit-`any` budget,
the generated API contract workflow and the soft-delete policy. See
[docs/testing.md](docs/testing.md) for the testing strategy.

## Deployment

Deployment is documented per target:

- [Docker](DOCKER_README.md)
- [AWS Lambda](AWS_LAMBDA_DEPLOYMENT.md)
- [EC2](EC2_FULLSTACK_DEPLOYMENT.md)
- [Google Cloud](GCLOUD_UBUNTU_DEPLOYMENT.md)
- [Vercel](VERCEL_DEPLOYMENT.md)
- [MCP server](MCP_SERVER.md)

## Mobile and desktop

```bash
cd mobile && npm start  # Expo dev server
npm run desktop:dev     # Electron shell
npm run desktop:dist:win
```
