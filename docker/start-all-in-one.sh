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

echo "Syncing Prisma schema with external database..."
npx prisma db push --accept-data-loss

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
