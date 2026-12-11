#!/bin/sh
set -e

# AppSail injects the port the instance must listen on. The backend reads PORT.
if [ -n "${X_ZOHO_CATALYST_LISTEN_PORT:-}" ]; then
  export PORT="${X_ZOHO_CATALYST_LISTEN_PORT}"
fi

# AppSail kills an instance that has not bound its port within ~10 seconds of
# start. Run `prisma migrate deploy` out of band (CI or a one-off job) before
# deploying, and keep startup fast. Set SKIP_STARTUP_MIGRATIONS=false only if
# you accept the extra startup time.
export SKIP_STARTUP_MIGRATIONS="${SKIP_STARTUP_MIGRATIONS:-true}"

exec /usr/local/bin/start-backend.sh
