#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
K8S_OVERLAY="${K8S_OVERLAY:-$ROOT_DIR/k8s/overlays/prod}"
NAMESPACE="${NAMESPACE:-jxbidding-prod}"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env.gcloud}"
IMAGE_NAME="${IMAGE_NAME:-jxbidding-backend:latest}"
RELEASE_NAME="${RELEASE_NAME:-k8s-deploy}"
KUBECONFIG_PATH="${KUBECONFIG_PATH:-$HOME/.kube/config}"
CONFIG_ONLY=0

for arg in "$@"; do
  case "$arg" in
    --config-only)
      CONFIG_ONLY=1
      ;;
    *)
      echo "Unknown argument: $arg" >&2
      exit 1
      ;;
  esac
done

export PATH="$HOME/.local/bin:$PATH"
if [[ -f "$KUBECONFIG_PATH" ]]; then
  export KUBECONFIG="$KUBECONFIG_PATH"
fi

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1" >&2
    exit 1
  fi
}

require_command kubectl
require_command grep
require_command cut
require_command date
require_command curl

if [[ "$CONFIG_ONLY" -eq 0 ]]; then
  require_command docker
fi

wait_for_public_health() {
  local url="${1}"
  local attempts="${2:-18}"
  local delay_seconds="${3:-5}"
  local tmp_body
  local http_code

  tmp_body="$(mktemp)"
  trap 'rm -f "$tmp_body"' RETURN

  for ((attempt = 1; attempt <= attempts; attempt++)); do
    http_code="$(curl -sS -o "$tmp_body" -w '%{http_code}' "$url" || true)"
    if [[ "$http_code" == "200" ]]; then
      cat "$tmp_body"
      return 0
    fi

    echo "Public health not ready yet (attempt ${attempt}/${attempts}, HTTP ${http_code:-error})."
    if (( attempt < attempts )); then
      sleep "$delay_seconds"
    fi
  done

  echo "Public health check failed after ${attempts} attempts." >&2
  if [[ -s "$tmp_body" ]]; then
    echo "Last response body:" >&2
    cat "$tmp_body" >&2
  fi
  return 1
}

ensure_cert_manager() {
  if kubectl get crd clusterissuers.cert-manager.io >/dev/null 2>&1; then
    return
  fi

  echo "Installing cert-manager CRDs and controllers..."
  kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.15.3/cert-manager.yaml
  kubectl -n cert-manager rollout status deploy/cert-manager --timeout=300s
  kubectl -n cert-manager rollout status deploy/cert-manager-cainjector --timeout=300s
  kubectl -n cert-manager rollout status deploy/cert-manager-webhook --timeout=300s
}

import_image() {
  if command -v k3d >/dev/null 2>&1; then
    if k3d cluster list 2>/dev/null | awk 'NR > 1 { print $1 }' | grep -Fxq "jxbidding"; then
      echo "Importing backend image into k3d cluster..."
      k3d image import "$IMAGE_NAME" -c jxbidding
      return
    fi
  fi

  if command -v k3s >/dev/null 2>&1; then
    echo "Importing backend image into k3s containerd..."
    if [[ "$(id -u)" -eq 0 ]]; then
      docker save "$IMAGE_NAME" | k3s ctr images import -
      return
    fi

    if sudo -n true >/dev/null 2>&1; then
      docker save "$IMAGE_NAME" | sudo k3s ctr images import -
      return
    fi

    echo "k3s is installed but importing into containerd requires sudo. Run 'sudo -v' in the server shell first, then rerun this script." >&2
    exit 1
  fi
}

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing env file: $ENV_FILE" >&2
  exit 1
fi

cd "$ROOT_DIR"

if [[ "$CONFIG_ONLY" -eq 1 ]]; then
  echo "Config-only deploy: skipping image build and import."
else
  echo "Building backend image..."
  docker build -f Dockerfile.backend -t "$IMAGE_NAME" .

  import_image
fi

echo "Applying namespace and secret..."
kubectl apply -f "$ROOT_DIR/k8s/namespace.yaml"

ensure_cert_manager

app_git_sha="${APP_GIT_SHA_OVERRIDE:-$(git rev-parse HEAD 2>/dev/null || true)}"
app_build_timestamp="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

kubectl -n "$NAMESPACE" create secret generic jxbidding-app-secrets \
  --dry-run=client -o yaml \
  --from-literal=DATABASE_URL="$(grep '^DATABASE_URL=' "$ENV_FILE" | cut -d= -f2-)" \
  --from-literal=JWT_SECRET="$(grep '^JWT_SECRET=' "$ENV_FILE" | cut -d= -f2-)" \
  --from-literal=AUCTION_CREDENTIALS_ENCRYPTION_KEY="$(grep '^AUCTION_CREDENTIALS_ENCRYPTION_KEY=' "$ENV_FILE" | cut -d= -f2-)" \
  --from-literal=BROWSERLESS_TOKEN="$(grep '^BROWSERLESS_TOKEN=' "$ENV_FILE" | cut -d= -f2-)" \
  --from-literal=AI_NVIDIA_API_KEY="$(grep '^AI_NVIDIA_API_KEY=' "$ENV_FILE" | cut -d= -f2- 2>/dev/null || true)" \
  --from-literal=SENTRY_DSN="$(grep '^SENTRY_DSN=' "$ENV_FILE" | cut -d= -f2-)" \
  --from-literal=APP_RELEASE="$RELEASE_NAME" \
  --from-literal=APP_GIT_SHA="$app_git_sha" \
  --from-literal=APP_BUILD_TIMESTAMP="$app_build_timestamp" \
  --from-literal=PROXY_SERVER="$(grep '^PROXY_SERVER=' "$ENV_FILE" | cut -d= -f2- 2>/dev/null || true)" \
  --from-literal=PROXY_USERNAME="$(grep '^PROXY_USERNAME=' "$ENV_FILE" | cut -d= -f2- 2>/dev/null || true)" \
  --from-literal=PROXY_PASSWORD="$(grep '^PROXY_PASSWORD=' "$ENV_FILE" | cut -d= -f2- 2>/dev/null || true)" \
  | kubectl apply -f -

echo "Applying manifests..."
kubectl kustomize --load-restrictor=LoadRestrictionsNone "$K8S_OVERLAY" | kubectl apply -f -

if [[ "$CONFIG_ONLY" -eq 1 ]]; then
  echo "Config-only deploy: skipping migration job."
else
  echo "Re-running migration job..."
  kubectl -n "$NAMESPACE" delete job jxbidding-prisma-migrate --ignore-not-found=true
  kubectl apply -f "$ROOT_DIR/k8s/migrate-job.yaml"
  kubectl -n "$NAMESPACE" wait --for=condition=complete job/jxbidding-prisma-migrate --timeout=300s
fi

echo "Restarting workloads..."
kubectl -n "$NAMESPACE" rollout restart deploy/jxbidding-browserless
kubectl -n "$NAMESPACE" rollout restart deploy/jxbidding-api
kubectl -n "$NAMESPACE" rollout restart deploy/jxbidding-worker
kubectl -n "$NAMESPACE" rollout restart deploy/jxbidding-scheduler

echo "Waiting for rollouts..."
kubectl -n "$NAMESPACE" rollout status deploy/jxbidding-browserless --timeout=300s
kubectl -n "$NAMESPACE" rollout status deploy/jxbidding-api --timeout=300s
kubectl -n "$NAMESPACE" rollout status deploy/jxbidding-worker --timeout=300s
kubectl -n "$NAMESPACE" rollout status deploy/jxbidding-scheduler --timeout=300s
kubectl -n "$NAMESPACE" rollout status statefulset/jxbidding-redis --timeout=300s

echo "Cluster state:"
kubectl -n "$NAMESPACE" get pods,svc,ingress,certificate

echo "Public health check:"
wait_for_public_health "https://server.bidnix.io/api/health/ready"

echo
echo "Deploy complete."
