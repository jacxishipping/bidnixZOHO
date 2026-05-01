#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

ENV_FILE=".env.docker"
COMPOSE_CMD=(docker compose --env-file "$ENV_FILE")
LEGACY_FAILED_MIGRATION="20260427074000_auth_email_verification_and_session_metadata"
SMOKE_CHECK_SCRIPT="${ROOT_DIR}/scripts/production-smoke-check.sh"
DIRECT_BACKEND_BASE_URL="${DIRECT_BACKEND_BASE_URL:-http://127.0.0.1:4000/api}"
PROXY_API_BASE_URL="${PROXY_API_BASE_URL:-http://127.0.0.1/api}"
FRONTEND_BASE_URL="${FRONTEND_BASE_URL:-http://127.0.0.1:3000}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing ${ROOT_DIR}/${ENV_FILE}. Run scripts/server-setup.sh on the droplet first."
  exit 1
fi

PREVIOUS_FRONTEND_IMAGE="$(docker inspect -f '{{.Image}}' jxbidding_frontend 2>/dev/null || true)"
PREVIOUS_BACKEND_IMAGE="$(docker inspect -f '{{.Image}}' jxbidding_backend 2>/dev/null || true)"

validate_deploy_inputs() {
  echo "Validating deploy inputs..."

  "${COMPOSE_CMD[@]}" config > /dev/null

  if grep -Eq '^JWT_SECRET=development-jwt-secret-please-change-1234567890$' "$ENV_FILE"; then
    echo "JWT_SECRET is still using the development placeholder in ${ENV_FILE}."
    return 1
  fi

  if grep -Eq '^AUCTION_CREDENTIALS_ENCRYPTION_KEY=development-encryption-key-change-me-1234567890$' "$ENV_FILE"; then
    echo "AUCTION_CREDENTIALS_ENCRYPTION_KEY is still using the development placeholder in ${ENV_FILE}."
    return 1
  fi

  if ! grep -Eq '^APP_BASE_URL=' "$ENV_FILE"; then
    echo "APP_BASE_URL is missing from ${ENV_FILE}. Set it to your public droplet URL or domain."
    return 1
  fi

  if grep -Eq '^APP_BASE_URL=https?://(localhost|127\.0\.0\.1)([:/]|$)' "$ENV_FILE"; then
    echo "APP_BASE_URL still points to localhost in ${ENV_FILE}."
    return 1
  fi

  if grep -Eq '^CORS_ORIGINS=.*(localhost|127\.0\.0\.1|\*)' "$ENV_FILE"; then
    echo "CORS_ORIGINS still points to localhost or wildcard in ${ENV_FILE}."
    return 1
  fi

  if grep -Eq '^NEXT_PUBLIC_API_URL=https?://(localhost|127\.0\.0\.1)([:/]|$)' "$ENV_FILE"; then
    echo "NEXT_PUBLIC_API_URL still points to localhost in ${ENV_FILE}. Use /api or a public API URL."
    return 1
  fi

  echo "Deploying release ${APP_RELEASE:-unknown} (${APP_GIT_SHA:-unknown})"
  return 0
}

print_failure_diagnostics() {
  echo "Recent deployment diagnostics:"
  "${COMPOSE_CMD[@]}" ps || true
  "${COMPOSE_CMD[@]}" logs --tail 80 backend frontend || true

  echo "Direct backend readiness response:"
  curl -i -sS "${DIRECT_BACKEND_BASE_URL}/health/ready" || true
  echo

  echo "Proxied backend readiness response:"
  curl -i -sS "${PROXY_API_BASE_URL}/health/ready" || true
  echo
}

run_smoke_checks() {
  echo "Running production smoke checks..."
  EXPECTED_GIT_SHA="${APP_GIT_SHA:-}" \
  EXPECTED_RELEASE="${APP_RELEASE:-}" \
  REQUIRE_PROXY=true \
  BACKEND_BASE_URL="$DIRECT_BACKEND_BASE_URL" \
  PROXY_BASE_URL="$PROXY_API_BASE_URL" \
  FRONTEND_BASE_URL="$FRONTEND_BASE_URL" \
  bash "$SMOKE_CHECK_SCRIPT"
}

wait_for_health() {
  local attempt

  echo "Waiting for app to be healthy..."
  for attempt in $(seq 1 60); do
    if curl -sf "${DIRECT_BACKEND_BASE_URL}/health/ready" > /dev/null 2>&1 \
      && curl -sf "${PROXY_API_BASE_URL}/health/ready" > /dev/null 2>&1 \
      && curl -sfI "${FRONTEND_BASE_URL}/login" > /dev/null 2>&1; then
      echo "App is healthy!"
      "${COMPOSE_CMD[@]}" ps
      return 0
    fi

    echo "Waiting... (${attempt}/60)"
    sleep 2
  done

  return 1
}

contains_legacy_failed_migration() {
  local output="$1"

  printf '%s\n' "$output" | grep -Fq "$LEGACY_FAILED_MIGRATION"
}

repair_legacy_failed_migration() {
  echo "Repairing legacy failed migration state for ${LEGACY_FAILED_MIGRATION}..."
  docker exec jxbidding_backend sh -lc "cd /app && npx prisma migrate resolve --applied '$LEGACY_FAILED_MIGRATION'"
}

run_prisma_migrations() {
  local attempt
  local migration_output

  echo "Applying Prisma migrations against configured DATABASE_URL..."

  for attempt in $(seq 1 30); do
    if migration_output="$(docker exec jxbidding_backend sh -lc 'cd /app && npx prisma migrate deploy' 2>&1)"; then
      printf '%s\n' "$migration_output"
      return 0
    fi

    printf '%s\n' "$migration_output" >&2

    if contains_legacy_failed_migration "$migration_output"; then
      repair_legacy_failed_migration
      if migration_output="$(docker exec jxbidding_backend sh -lc 'cd /app && npx prisma migrate deploy' 2>&1)"; then
        printf '%s\n' "$migration_output"
        return 0
      fi
      printf '%s\n' "$migration_output" >&2
    fi

    echo "Waiting for backend container to accept Prisma commands... (${attempt}/30)"
    sleep 2
  done

  return 1
}

verify_migration_history() {
  local status_output

  echo "Verifying Prisma migration history against configured DATABASE_URL..."
  if status_output="$(docker exec jxbidding_backend sh -lc 'cd /app && npx prisma migrate status' 2>&1)"; then
    printf '%s\n' "$status_output"
    return 0
  fi

  printf '%s\n' "$status_output" >&2

  if contains_legacy_failed_migration "$status_output"; then
    repair_legacy_failed_migration
    docker exec jxbidding_backend sh -lc 'cd /app && npx prisma migrate status'
    return $?
  fi

  return 1
}

rollback() {
  echo "Health check failed. Attempting rollback to previous application images..."

  if [[ -n "$PREVIOUS_FRONTEND_IMAGE" ]]; then
    if docker image inspect "$PREVIOUS_FRONTEND_IMAGE" > /dev/null 2>&1; then
      docker tag "$PREVIOUS_FRONTEND_IMAGE" jxbidding-frontend:latest
    else
      echo "Previous frontend image digest no longer exists locally."
    fi
  else
    echo "No previous frontend image found."
  fi

  if [[ -n "$PREVIOUS_BACKEND_IMAGE" ]]; then
    if docker image inspect "$PREVIOUS_BACKEND_IMAGE" > /dev/null 2>&1; then
      docker tag "$PREVIOUS_BACKEND_IMAGE" jxbidding-backend:latest
    else
      echo "Previous backend image digest no longer exists locally."
    fi
  else
    echo "No previous backend image found."
  fi

  "${COMPOSE_CMD[@]}" up -d --force-recreate frontend backend

  if wait_for_health && run_smoke_checks; then
    echo "Rollback completed successfully."
    return 0
  fi

  echo "Rollback health check failed. Manual intervention required."
  return 1
}

if ! validate_deploy_inputs; then
  exit 1
fi

"${COMPOSE_CMD[@]}" pull postgres redis browserless

if ! "${COMPOSE_CMD[@]}" up -d --build --remove-orphans; then
  echo "Compose rollout command failed before health checks."
  print_failure_diagnostics
  rollback
  exit $?
fi

if ! run_prisma_migrations; then
  echo "Prisma migrate deploy failed after rollout."
  print_failure_diagnostics
  rollback
  exit $?
fi

if wait_for_health; then
  if ! verify_migration_history; then
    echo "Prisma migration history verification failed after rollout."
    print_failure_diagnostics
    rollback
    exit $?
  fi

  if ! run_smoke_checks; then
    echo "Production smoke checks failed after rollout."
    print_failure_diagnostics
    rollback
    exit $?
  fi

  docker image prune -f
  exit 0
fi

print_failure_diagnostics

rollback