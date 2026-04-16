#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# JXBidding — Kubernetes Deployment Script
# Usage: ./k8s/deploy.sh [build|deploy|all|status|logs]
# ─────────────────────────────────────────────────────────────
set -euo pipefail

REGISTRY="${REGISTRY:-registry.digitalocean.com/jxbidding}"
TAG="${TAG:-latest}"
NAMESPACE="jxbidding"

FRONTEND_IMAGE="${REGISTRY}/frontend:${TAG}"
BACKEND_IMAGE="${REGISTRY}/backend:${TAG}"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log() { echo -e "${GREEN}[deploy]${NC} $1"; }
warn() { echo -e "${YELLOW}[warn]${NC} $1"; }
err() { echo -e "${RED}[error]${NC} $1" >&2; }

# ── Build & push Docker images ──────────────────────────────
cmd_build() {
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
  log "Applying namespace..."
  kubectl apply -f k8s/namespace.yaml

  log "Applying config and secrets..."
  kubectl apply -f k8s/configmap.yaml
  kubectl apply -f k8s/secrets.yaml

  log "Deploying Redis..."
  kubectl apply -f k8s/redis.yaml

  log "Deploying Browserless..."
  kubectl apply -f k8s/browserless.yaml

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
