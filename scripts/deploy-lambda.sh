#!/usr/bin/env bash
# Build and deploy the Bidnix API Lambda via AWS SAM.
# Requires: docker, sam, aws CLI, and env vars listed below.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMPLATE="${ROOT_DIR}/aws/sam/template.yaml"
STACK_NAME="${STACK_NAME:-bidnix-api-lambda}"
REGION="${AWS_REGION:-${AWS_DEFAULT_REGION:-us-east-1}}"

required=(
  DATABASE_URL
  JWT_SECRET
  AUCTION_CREDENTIALS_ENCRYPTION_KEY
  REDIS_URL
  BROWSERLESS_URL
  BROWSERLESS_TOKEN
)

missing=()
for name in "${required[@]}"; do
  if [[ -z "${!name:-}" ]]; then
    missing+=("$name")
  fi
done

if ((${#missing[@]} > 0)); then
  echo "Missing required environment variable(s): ${missing[*]}" >&2
  echo "See .env.lambda.example" >&2
  exit 1
fi

if ! command -v sam >/dev/null 2>&1; then
  echo "AWS SAM CLI is required (https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html)" >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required to build Dockerfile.lambda" >&2
  exit 1
fi

STAGE_NAME="${STAGE_NAME:-prod}"
CORS_ORIGINS="${CORS_ORIGINS:-https://j-xbidding.vercel.app}"
APP_BASE_URL="${APP_BASE_URL:-https://j-xbidding.vercel.app}"
MEMORY_SIZE="${MEMORY_SIZE:-1024}"
TIMEOUT_SECONDS="${TIMEOUT_SECONDS:-30}"

cd "$ROOT_DIR"

echo "Building Lambda image with SAM…"
sam build --template "$TEMPLATE"

echo "Deploying stack ${STACK_NAME} in ${REGION}…"
sam deploy \
  --stack-name "$STACK_NAME" \
  --region "$REGION" \
  --capabilities CAPABILITY_IAM \
  --resolve-s3 \
  --resolve-image-repos \
  --no-fail-on-empty-changeset \
  --parameter-overrides \
    "StageName=${STAGE_NAME}" \
    "CorsOrigins=${CORS_ORIGINS}" \
    "AppBaseUrl=${APP_BASE_URL}" \
    "DatabaseUrl=${DATABASE_URL}" \
    "JwtSecret=${JWT_SECRET}" \
    "AuctionCredentialsEncryptionKey=${AUCTION_CREDENTIALS_ENCRYPTION_KEY}" \
    "RedisUrl=${REDIS_URL}" \
    "BrowserlessUrl=${BROWSERLESS_URL}" \
    "BrowserlessToken=${BROWSERLESS_TOKEN}" \
    "MemorySize=${MEMORY_SIZE}" \
    "TimeoutSeconds=${TIMEOUT_SECONDS}"

echo
echo "Done. Set NEXT_PUBLIC_API_URL to the stack output HttpApiUrl + /api"
echo "Example: https://xxxx.execute-api.${REGION}.amazonaws.com/${STAGE_NAME}/api"
