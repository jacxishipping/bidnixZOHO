#!/bin/sh
set -e

MIGRATE_OUTPUT=""

run_migrate_deploy() {
  if MIGRATE_OUTPUT="$(npx prisma migrate deploy 2>&1)"; then
    printf '%s\n' "$MIGRATE_OUTPUT"
    return 0
  fi

  printf '%s\n' "$MIGRATE_OUTPUT" >&2
  return 1
}

APP_ROOT="${APP_ROOT:-$(pwd)}"
DIST_DIR="${APP_ROOT}/dist"

baseline_legacy_database() {
  echo "Baselining legacy database against existing Prisma migration history..."

  for migration_dir in "${APP_ROOT}"/prisma/migrations/*; do
    if [ ! -d "$migration_dir" ]; then
      continue
    fi

    migration_name="$(basename "$migration_dir")"
    echo "Marking ${migration_name} as applied..."
    npx prisma migrate resolve --applied "$migration_name"
  done
}

echo "Applying Prisma migrations..."
if [ "${SKIP_STARTUP_MIGRATIONS:-false}" != "true" ]; then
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
else
  echo "Skipping Prisma migrations in container startup; relying on init container."
fi

if [ "${APP_ENTRY:-backend}" = "worker" ]; then
  if [ -f "${DIST_DIR}/main-worker.js" ]; then
    exec node "${DIST_DIR}/main-worker.js"
  fi

  if [ -f "${DIST_DIR}/src/main-worker.js" ]; then
    exec node "${DIST_DIR}/src/main-worker.js"
  fi
fi

if [ "${APP_ENTRY:-backend}" = "viewer" ]; then
  if [ -f "${DIST_DIR}/main-viewer.js" ]; then
    exec node "${DIST_DIR}/main-viewer.js"
  fi

  if [ -f "${DIST_DIR}/src/main-viewer.js" ]; then
    exec node "${DIST_DIR}/src/main-viewer.js"
  fi
fi

if [ -f "${DIST_DIR}/main.js" ]; then
  exec node "${DIST_DIR}/main.js"
fi

if [ -f "${DIST_DIR}/src/main.js" ]; then
  exec node "${DIST_DIR}/src/main.js"
fi

BACKEND_ENTRY="$(find "${DIST_DIR}" -type f -name main.js 2>/dev/null | head -n 1)"

if [ -z "${BACKEND_ENTRY}" ]; then
  echo "Compiled NestJS entrypoint not found under ${DIST_DIR}."
  exit 1
fi

exec node "${BACKEND_ENTRY}"