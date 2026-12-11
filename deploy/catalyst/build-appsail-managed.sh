#!/usr/bin/env bash
# Builds the AppSail managed-runtime bundle for the Bidnix backend.
#
# Use this when no Docker daemon is available: AppSail runs the Node process
# directly with `node start.js` (see app-config.json).
#
# Requires a Linux environment with Node 22 (WSL Ubuntu works), because the
# bundle must contain Linux binaries (Prisma engines, native modules).
# On Windows:  wsl -d Ubuntu-24.04 -- bash deploy/catalyst/build-appsail-managed.sh
#
# Compile the backend first on the machine that owns node_modules:
#   npx nest build --path tsconfig.backend.json
# (If `npm run backend:build` fails with EPERM on the Prisma DLL, a running dev
# server holds the file open; the plain nest build above is enough because the
# Prisma Client is regenerated for Linux inside the staging directory.)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_ROOT="${APP_ROOT:-$(cd "${SCRIPT_DIR}/../.." && pwd)}"
STAGE="${STAGE:-/opt/bidnix-appsail}"
OUT="${OUT:-${SCRIPT_DIR}/appsail/build}"
NODE_BIN="${NODE_BIN:-/opt/node22/bin}"

export PATH="${NODE_BIN}:${PATH}"

if [ ! -f "${APP_ROOT}/dist/src/main.js" ]; then
  echo "dist/src/main.js not found. Run 'npx nest build --path tsconfig.backend.json' first." >&2
  exit 1
fi

echo "==> Staging production dependencies for Linux in ${STAGE}"
rm -rf "${STAGE}"
mkdir -p "${STAGE}"
cp "${APP_ROOT}/package.json" "${APP_ROOT}/package-lock.json" "${APP_ROOT}/prisma.config.ts" "${STAGE}/"
cp -r "${APP_ROOT}/prisma" "${STAGE}/"
(cd "${STAGE}" && npm ci --no-audit --no-fund)

echo "==> Generating Prisma Client for Linux (native + rhel targets)"
(cd "${STAGE}" && npx prisma generate)

# Keep the full dependency tree, like Dockerfile.backend: the runtime imports
# @nestjs/swagger (a devDependency) and the startup path uses the Prisma CLI.

echo "==> Copying compiled backend and entrypoint"
cp -r "${APP_ROOT}/dist" "${STAGE}/"
cp "${SCRIPT_DIR}/appsail/start.js" "${STAGE}/"

echo "==> Copying bundle to ${OUT}"
rm -rf "${OUT}"
mkdir -p "${OUT}"
cp -r "${STAGE}/." "${OUT}/"

echo "==> Done: $(du -sh "${OUT}" | cut -f1) in ${OUT}"
echo "Next: fill in deploy/catalyst/appsail/app-config.json, then"
echo "  catalyst deploy appsail --name bidnix-backend"
