#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

ENV_FILE=".env.docker"
COMPOSE_CMD=(docker compose --env-file "$ENV_FILE")
LEGACY_FAILED_MIGRATION="20260427074000_auth_email_verification_and_session_metadata"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing ${ROOT_DIR}/${ENV_FILE}. Run scripts/server-setup.sh on the droplet first."
  exit 1
fi

PREVIOUS_FRONTEND_IMAGE="$(docker inspect -f '{{.Image}}' jxbidding_frontend 2>/dev/null || true)"
PREVIOUS_BACKEND_IMAGE="$(docker inspect -f '{{.Image}}' jxbidding_backend 2>/dev/null || true)"

wait_for_health() {
  local attempt

  echo "Waiting for app to be healthy..."
  for attempt in $(seq 1 60); do
    if curl -sf http://localhost:4000/api/health > /dev/null 2>&1 \
      && curl -sfI http://localhost:3000/login > /dev/null 2>&1 \
      && curl -sfI http://localhost:3000/customer-desk > /dev/null 2>&1; then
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

  if wait_for_health; then
    echo "Rollback completed successfully."
    return 0
  fi

  echo "Rollback health check failed. Manual intervention required."
  return 1
}

"${COMPOSE_CMD[@]}" pull postgres redis browserless

if ! "${COMPOSE_CMD[@]}" up -d --build --remove-orphans; then
  echo "Compose rollout command failed before health checks."
  echo "Recent logs from failed rollout:"
  "${COMPOSE_CMD[@]}" ps || true
  "${COMPOSE_CMD[@]}" logs --tail 50 backend frontend || true
  rollback
  exit $?
fi

if ! run_prisma_migrations; then
  echo "Prisma migrate deploy failed after rollout."
  echo "Recent logs from failed rollout:"
  "${COMPOSE_CMD[@]}" ps || true
  "${COMPOSE_CMD[@]}" logs --tail 50 backend frontend || true
  rollback
  exit $?
fi

if wait_for_health; then
  if ! verify_migration_history; then
    echo "Prisma migration history verification failed after rollout."
    echo "Recent logs from failed rollout:"
    "${COMPOSE_CMD[@]}" ps || true
    "${COMPOSE_CMD[@]}" logs --tail 50 backend frontend || true
    rollback
    exit $?
  fi

  docker image prune -f
  exit 0
fi

echo "Recent logs from failed rollout:"
"${COMPOSE_CMD[@]}" ps
"${COMPOSE_CMD[@]}" logs --tail 50 backend frontend

rollback