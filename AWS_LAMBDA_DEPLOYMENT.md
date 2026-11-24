# Deploy Bidnix API to AWS Lambda

Bidnix is a multi-process system. **Only the NestJS HTTP API belongs on Lambda.** Live Socket.IO, Copart WebSocket upgrades, BullMQ workers, cron, and Browserless need long-running hosts.

## Topology

| Piece                    | Where it runs                                  | Why                                       |
| ------------------------ | ---------------------------------------------- | ----------------------------------------- |
| Nest REST API (`/api/*`) | **AWS Lambda** + API Gateway HTTP API          | Request/response; scales to zero          |
| Next.js admin/landing    | **Vercel** (current) or Amplify Hosting        | Already wired via `NEXT_PUBLIC_API_URL`   |
| BullMQ worker + cron     | **ECS Fargate** / existing Docker/`k8s` worker | Long-lived Redis consumers + `@Cron`      |
| Browserless / Chromium   | Browserless Cloud or ECS                       | Chromium is not a fit for Lambda          |
| PostgreSQL               | RDS / Aurora / Neon                            | Lambda has no durable local disk          |
| Redis                    | ElastiCache / MemoryDB / Upstash               | Required in production for queues + cache |
| Mobile / desktop clients | Unchanged                                      | Point API base URL at the HTTP API        |

This repo ships:

- `Dockerfile.lambda` — Nest + [AWS Lambda Web Adapter](https://github.com/awslabs/aws-lambda-web-adapter) (recommended)
- `aws/sam/template.yaml` — SAM stack (function, HTTP API, Function URL)
- `src/lambda.ts` — optional zip handler via `@codegenie/serverless-express`
- `.env.lambda.example` — env template

On Lambda the process sets `DEPLOYMENT_TARGET=lambda`, disables workers/cron, skips startup migrations, and **does not** attach Socket.IO or Copart upgrade handlers (`src/main.ts`).

## Prerequisites

1. AWS account with permission for Lambda, ECR, API Gateway, IAM, CloudFormation
2. Docker Desktop / daemon
3. [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) + AWS CLI
4. Managed Postgres and Redis reachable from Lambda (public endpoints or VPC + NAT)
5. Browserless WebSocket endpoint (`BROWSERLESS_URL` / `BROWSERLESS_TOKEN`)

Run Prisma migrations **before** traffic hits Lambda (Lambda sets `SKIP_STARTUP_MIGRATIONS=true`):

```bash
DATABASE_URL='postgresql://…' npx prisma migrate deploy
```

## Deploy (container + SAM)

From the repo root:

```bash
# 1. One-time: copy and edit config (do not commit secrets)
cp aws/sam/samconfig.toml.example aws/sam/samconfig.toml

# 2. Build the Lambda container image via SAM
sam build --template aws/sam/template.yaml

# 3. Deploy (guided the first time)
sam deploy --template .aws-sam/build/template.yaml --guided --resolve-image-repos
```

Or with explicit parameters:

```bash
sam deploy \
  --template-file aws/sam/template.yaml \
  --stack-name bidnix-api-lambda \
  --resolve-s3 \
  --resolve-image-repos \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    StageName=prod \
    CorsOrigins=https://j-xbidding.vercel.app \
    AppBaseUrl=https://j-xbidding.vercel.app \
    DatabaseUrl="$DATABASE_URL" \
    JwtSecret="$JWT_SECRET" \
    AuctionCredentialsEncryptionKey="$AUCTION_CREDENTIALS_ENCRYPTION_KEY" \
    RedisUrl="$REDIS_URL" \
    BrowserlessUrl="$BROWSERLESS_URL" \
    BrowserlessToken="$BROWSERLESS_TOKEN"
```

SAM prints `HttpApiUrl` and `FunctionUrl`. Point the frontend at the API:

```bash
# Next.js build-time public URL — include the /api suffix Nest already uses
NEXT_PUBLIC_API_URL="https://{HttpApiId}.execute-api.{region}.amazonaws.com/prod/api"
```

Smoke test:

```bash
curl -sS "$HttpApiUrl/api/health/live"
curl -sS "$FunctionUrl/api/health/live"
```

## Workers, live bidding, Browserless

Keep the existing worker image (`Dockerfile.backend` + `APP_ENTRY=worker`) on ECS Fargate or your current VM/k8s:

```bash
# Example: same image family, different command/env
APP_ENTRY=worker
QUEUE_WORKERS_ENABLED=true
SCHEDULER_ENABLED=true
# DATABASE_URL / REDIS_URL / BROWSERLESS_* same as Lambda
```

Without that worker:

- auction sync jobs do not run
- email outbox / invoice cron do not run
- live Socket.IO fan-out is unavailable on the Lambda URL

For live auction WebViews, keep a long-lived API or dedicated viewer process (`main-viewer.ts`) that can accept HTTP upgrades.

## Optional: zip handler (`src/lambda.ts`)

Use when you want a classic Node zip instead of a container. Build the Nest backend, then package `dist/src/lambda.js` with production `node_modules` and the Prisma engine for `rhel-openssl-3.0.x` (already in `schema.prisma` `binaryTargets`). Handler name: `dist/src/lambda.handler`. Prefer the container path for Prisma + dependency size.

## Cold starts and limits

- First invoke boots Nest + Prisma; expect multi-second cold starts. Raise memory (1024–2048 MB) and optionally add provisioned concurrency on the `live` alias.
- Request timeout defaults to 30s in the SAM template; auction scrape calls that need longer should stay on the worker.
- Ephemeral `/tmp` is not durable storage — sessions and uploads must use Redis/S3/DB.
- Bind is already `0.0.0.0:$PORT` for the Web Adapter (`PORT=8080`).

## Security notes

- Pass secrets through SAM parameters, Secrets Manager, or SSM — not committed files.
- Restrict Function URL / HTTP API with IAM, JWT authorizers, or WAF when you leave internal smoke-test mode.
- `CORS_ORIGINS` should list real frontend origins in production (Nest enforces this separately from API Gateway CORS).

## Rollback

```bash
# Redeploy previous image tag / stack
sam deploy --no-confirm-changeset   # after pinning an older DockerTag
# Or delete the stack when tearing down
aws cloudformation delete-stack --stack-name bidnix-api-lambda
```
