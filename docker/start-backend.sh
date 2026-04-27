#!/bin/sh
set -e

echo "Applying Prisma migrations..."
if ! npx prisma migrate deploy; then
  echo "Prisma migrate deploy failed. Falling back to prisma db push for legacy database state."
  npx prisma db push --skip-generate
fi

if [ -f "/app/dist/main.js" ]; then
  exec node /app/dist/main.js
fi

if [ -f "/app/dist/src/main.js" ]; then
  exec node /app/dist/src/main.js
fi

BACKEND_ENTRY="$(find /app/dist -type f -name main.js 2>/dev/null | head -n 1)"

if [ -z "${BACKEND_ENTRY}" ]; then
  echo "Compiled NestJS entrypoint not found under /app/dist."
  exit 1
fi

exec node "${BACKEND_ENTRY}"