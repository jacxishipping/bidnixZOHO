#!/bin/sh
set -e

BACKEND_PORT="${PORT:-4000}"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"

export DATABASE_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:5432/auction_management?schema=public}"
export NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-http://localhost:${BACKEND_PORT}/api}"

# Wait for Redis to be ready (if REDIS_URL is set)
if [ -n "${REDIS_URL}" ]; then
  echo "Waiting for Redis..."
  REDIS_HOST=$(echo "${REDIS_URL}" | sed 's|redis://||' | cut -d: -f1)
  REDIS_PORT=$(echo "${REDIS_URL}" | sed 's|redis://||' | cut -d: -f2 | cut -d/ -f1)
  REDIS_PORT="${REDIS_PORT:-6379}"
  for i in $(seq 1 30); do
    if nc -z "${REDIS_HOST}" "${REDIS_PORT}" 2>/dev/null; then
      echo "Redis is ready"
      break
    fi
    echo "Waiting for Redis... ($i/30)"
    sleep 1
  done
fi

BACKEND_ENTRY=""

MIGRATE_OUTPUT=""

run_migrate_deploy() {
  if MIGRATE_OUTPUT="$(npx prisma migrate deploy 2>&1)"; then
    printf '%s\n' "$MIGRATE_OUTPUT"
    return 0
  fi

  printf '%s\n' "$MIGRATE_OUTPUT" >&2
  return 1
}

baseline_legacy_database() {
  echo "Baselining legacy database against existing Prisma migration history..."

  for migration_dir in /app/prisma/migrations/*; do
    if [ ! -d "$migration_dir" ]; then
      continue
    fi

    migration_name="$(basename "$migration_dir")"
    echo "Marking ${migration_name} as applied..."
    npx prisma migrate resolve --applied "$migration_name"
  done
}

if [ -f "/app/dist/main.js" ]; then
  BACKEND_ENTRY="/app/dist/main.js"
elif [ -f "/app/dist/src/main.js" ]; then
  BACKEND_ENTRY="/app/dist/src/main.js"
else
  BACKEND_ENTRY="$(find /app/dist -type f -name main.js 2>/dev/null | head -n 1)"
fi

if [ -z "${BACKEND_ENTRY}" ]; then
  echo "Compiled NestJS entrypoint not found under /app/dist."
  exit 1
fi

echo "Applying Prisma migrations..."
if ! run_migrate_deploy; then
  if printf '%s\n' "$MIGRATE_OUTPUT" | grep -Eq 'P3005|schema is not empty|no migration table'; then
    if [ "${ALLOW_LEGACY_DB_BASELINE:-false}" = "true" ]; then
      baseline_legacy_database

      echo "Re-running Prisma migrations after baseline..."
      if ! run_migrate_deploy; then
        echo "Prisma migrate deploy still failed after baseline. Refusing to start with unresolved migration history." >&2
        exit 1
      fi
    else
      echo "Prisma found a non-empty database without migration history. Refusing to baseline it automatically." >&2
      echo "Set ALLOW_LEGACY_DB_BASELINE=true only after backing up and reviewing the existing database." >&2
      exit 1
    fi
  else
    echo "Prisma migrate deploy failed. Refusing to start with unresolved migration history." >&2
    exit 1
  fi
fi

echo "Starting NestJS backend (with WebSockets + cron jobs) on port ${BACKEND_PORT}..."
node "${BACKEND_ENTRY}" &
BACKEND_PID=$!

echo "Starting Next.js frontend on port ${FRONTEND_PORT}..."
npm run start -- -H 0.0.0.0 -p "${FRONTEND_PORT}" &
FRONTEND_PID=$!

shutdown() {
  echo "Stopping application processes..."
  kill "${BACKEND_PID}" "${FRONTEND_PID}" 2>/dev/null || true
  wait "${BACKEND_PID}" "${FRONTEND_PID}" 2>/dev/null || true
}

trap shutdown INT TERM

wait "${BACKEND_PID}" "${FRONTEND_PID}"
