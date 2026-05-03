#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# JXBidding — Kubernetes Deployment Script
# Usage: ./k8s/deploy.sh [build|deploy|all|status|logs]
# ─────────────────────────────────────────────────────────────
set -euo pipefail

REGISTRY="${REGISTRY:-registry.digitalocean.com/jxbidding}"
TAG="${TAG:-latest}"
NAMESPACE="jxbidding"
ENV_FILE="${ENV_FILE:-.env.docker}"
APP_BASE_URL="${APP_BASE_URL:-}"

FRONTEND_IMAGE="${REGISTRY}/frontend:${TAG}"
BACKEND_IMAGE="${REGISTRY}/backend:${TAG}"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log() { echo -e "${GREEN}[deploy]${NC} $1"; }
warn() { echo -e "${YELLOW}[warn]${NC} $1"; }
err() { echo -e "${RED}[error]${NC} $1" >&2; }

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    err "Required command not found: $1"
    exit 1
  fi
}

load_env_file() {
  if [[ ! -f "$ENV_FILE" ]]; then
    err "Environment file not found: $ENV_FILE"
    exit 1
  fi

  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
}

require_env() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    err "Required environment variable is missing: $name"
    exit 1
  fi
}

apply_runtime_config() {
  load_env_file

  local public_app_url="${APP_BASE_URL:-${NEXT_PUBLIC_WEB_URL:-}}"

  require_env JWT_SECRET
  require_env AUCTION_CREDENTIALS_ENCRYPTION_KEY
  require_env TARGET_LOGIN_URL
  require_env DASHBOARD_URL

  local postgres_db="${POSTGRES_DB:-auction_management}"
  local postgres_user="${POSTGRES_USER:-postgres}"
  local postgres_password="${POSTGRES_PASSWORD:-postgres}"

  if [[ -z "${DATABASE_URL:-}" ]]; then
    DATABASE_URL="postgresql://${postgres_user}:${postgres_password}@postgres-svc.jxbidding.svc.cluster.local:5432/${postgres_db}?schema=public"
    warn "DATABASE_URL not set in $ENV_FILE; using in-cluster PostgreSQL at postgres-svc.jxbidding.svc.cluster.local."
  fi

  if [[ -z "${JWT_REFRESH_SECRET:-}" ]]; then
    warn "JWT_REFRESH_SECRET not found in $ENV_FILE; defaulting it to JWT_SECRET for Kubernetes deploy."
    JWT_REFRESH_SECRET="$JWT_SECRET"
  fi

  if [[ -z "$public_app_url" ]]; then
    warn "APP_BASE_URL is not set; using placeholder value from k8s/configmap.yaml."
    public_app_url="https://REPLACE_WITH_PUBLIC_APP_URL"
  fi

  log "Applying config map from environment..."
  kubectl -n "$NAMESPACE" create configmap jxbidding-config \
    --from-literal=NODE_ENV=production \
    --from-literal=BACKEND_PORT=4000 \
    --from-literal=FRONTEND_PORT=3000 \
    --from-literal=PORT=4000 \
    --from-literal=REDIS_URL=redis://redis-svc.jxbidding.svc.cluster.local:6379 \
    --from-literal=BROWSERLESS_URL=ws://browserless-svc.jxbidding.svc.cluster.local:3000 \
    --from-literal=BROWSERLESS_TOKEN="${BROWSERLESS_TOKEN:-jxbidding-scraper}" \
    --from-literal=NEXT_PUBLIC_API_URL=/api \
    --from-literal=INTERNAL_API_URL=http://backend-svc.jxbidding.svc.cluster.local:4000/api \
    --from-literal=APP_BASE_URL="$public_app_url" \
    --from-literal=AUTH_COOKIE_SECURE="${AUTH_COOKIE_SECURE:-true}" \
    --from-literal=TARGET_LOGIN_URL="$TARGET_LOGIN_URL" \
    --from-literal=DASHBOARD_URL="$DASHBOARD_URL" \
    --from-literal=AUCTION_SYNC_ENABLED="${AUCTION_SYNC_ENABLED:-true}" \
    --from-literal=AUCTION_SYNC_CRON="${AUCTION_SYNC_CRON:-*/5 * * * *}" \
    --dry-run=client -o yaml | kubectl apply -f -

  log "Applying secret from environment..."
  kubectl -n "$NAMESPACE" create secret generic jxbidding-secrets \
    --from-literal=DATABASE_URL="$DATABASE_URL" \
    --from-literal=POSTGRES_DB="$postgres_db" \
    --from-literal=POSTGRES_USER="$postgres_user" \
    --from-literal=POSTGRES_PASSWORD="$postgres_password" \
    --from-literal=JWT_SECRET="$JWT_SECRET" \
    --from-literal=JWT_REFRESH_SECRET="$JWT_REFRESH_SECRET" \
    --from-literal=AUCTION_CREDENTIALS_ENCRYPTION_KEY="$AUCTION_CREDENTIALS_ENCRYPTION_KEY" \
    --dry-run=client -o yaml | kubectl apply -f -
}

# ── Build & push Docker images ──────────────────────────────
cmd_build() {
  require_command docker
  log "Building frontend image: ${FRONTEND_IMAGE}"
  docker build -t "${FRONTEND_IMAGE}" -f Dockerfile.frontend .

  log "Building backend image: ${BACKEND_IMAGE}"
  docker build -t "${BACKEND_IMAGE}" -f Dockerfile.backend .

  log "Pushing images to registry..."
  docker push "${FRONTEND_IMAGE}"
  docker push "${BACKEND_IMAGE}"

  log "Images pushed successfully."
}

# ── Apply K8s manifests ──────────────────────────────────────
cmd_deploy() {
  require_command kubectl

  log "Applying namespace..."
  kubectl apply -f k8s/namespace.yaml

  apply_runtime_config

  log "Deploying PostgreSQL..."
  kubectl apply -f k8s/postgres.yaml

  log "Deploying Redis..."
  kubectl apply -f k8s/redis.yaml

  log "Deploying Browserless..."
  kubectl apply -f k8s/browserless.yaml

  log "Waiting for PostgreSQL to be ready..."
  kubectl -n "${NAMESPACE}" rollout status statefulset/postgres --timeout=180s

  log "Waiting for Redis to be ready..."
  kubectl -n "${NAMESPACE}" rollout status statefulset/redis --timeout=120s

  log "Deploying backend..."
  kubectl apply -f k8s/backend.yaml

  log "Deploying frontend..."
  kubectl apply -f k8s/frontend.yaml

  log "Applying ingress rules..."
  kubectl apply -f k8s/ingress.yaml

  log "Applying auto-scaling policies..."
  kubectl apply -f k8s/hpa.yaml

  log "Applying pod disruption budgets..."
  kubectl apply -f k8s/pdb.yaml

  log "Applying network policies..."
  kubectl apply -f k8s/network-policies.yaml

  log "Waiting for backend rollout..."
  kubectl -n "${NAMESPACE}" rollout status deployment/backend --timeout=180s

  log "Waiting for frontend rollout..."
  kubectl -n "${NAMESPACE}" rollout status deployment/frontend --timeout=180s

  log "Deployment complete!"
  cmd_status
}

# ── Rolling update (rebuild + restart) ───────────────────────
cmd_update() {
  cmd_build

  log "Triggering rolling restart..."
  kubectl -n "${NAMESPACE}" rollout restart deployment/frontend
  kubectl -n "${NAMESPACE}" rollout restart deployment/backend

  log "Waiting for rollouts..."
  kubectl -n "${NAMESPACE}" rollout status deployment/frontend --timeout=180s
  kubectl -n "${NAMESPACE}" rollout status deployment/backend --timeout=180s

  log "Update complete!"
  cmd_status
}

# ── Status check ─────────────────────────────────────────────
cmd_status() {
  log "Cluster status for namespace: ${NAMESPACE}"
  echo ""
  kubectl -n "${NAMESPACE}" get pods -o wide
  echo ""
  kubectl -n "${NAMESPACE}" get svc
  echo ""
  kubectl -n "${NAMESPACE}" get hpa
  echo ""
  kubectl -n "${NAMESPACE}" get ingress
}

# ── View logs ────────────────────────────────────────────────
cmd_logs() {
  local app="${2:-backend}"
  log "Tailing logs for ${app}..."
  kubectl -n "${NAMESPACE}" logs -l "app=${app}" --tail=100 -f
}

# ── Entrypoint ───────────────────────────────────────────────
case "${1:-help}" in
  build)  cmd_build ;;
  deploy) cmd_deploy ;;
  update) cmd_update ;;
  all)    cmd_build && cmd_deploy ;;
  status) cmd_status ;;
  logs)   cmd_logs "$@" ;;
  *)
    echo "Usage: $0 {build|deploy|update|all|status|logs [app]}"
    echo ""
    echo "Commands:"
    echo "  build   — Build and push Docker images"
    echo "  deploy  — Apply all K8s manifests"
    echo "  update  — Rebuild images + rolling restart"
    echo "  all     — Build + deploy (first-time setup)"
    echo "  status  — Show cluster status"
    echo "  logs    — Tail logs (default: backend)"
    exit 1
    ;;
esac
