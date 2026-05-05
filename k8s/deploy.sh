#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# JXBidding — Kubernetes Deployment Script
# Usage: ./k8s/deploy.sh [build|deploy|all|status|logs]
# ─────────────────────────────────────────────────────────────
set -euo pipefail

REGISTRY="${REGISTRY:-registry.digitalocean.com/bidnix}"
TAG="${TAG:-latest}"
NAMESPACE="jxbidding"
ENV_FILE="${ENV_FILE:-.env.docker}"
APP_BASE_URL="${APP_BASE_URL:-}"
IMAGE_PULL_SECRET_NAME="${IMAGE_PULL_SECRET_NAME:-jxbidding-registry}"
ENABLE_TLS="${ENABLE_TLS:-false}"
TLS_MODE="${TLS_MODE:-self-signed}"
TLS_REDIRECT="${TLS_REDIRECT:-true}"
TLS_SECRET_NAME="${TLS_SECRET_NAME:-jxbidding-tls}"
TLS_CERT_FILE="${TLS_CERT_FILE:-}"
TLS_KEY_FILE="${TLS_KEY_FILE:-}"
TLS_HOST="${TLS_HOST:-}"
TLS_SELF_SIGNED_DAYS="${TLS_SELF_SIGNED_DAYS:-30}"
INGRESS_HOST="${INGRESS_HOST:-}"
CERT_MANAGER_EMAIL="${CERT_MANAGER_EMAIL:-}"
CERT_MANAGER_ISSUER_NAME="${CERT_MANAGER_ISSUER_NAME:-letsencrypt-prod}"
CERT_MANAGER_MANIFEST_URL="${CERT_MANAGER_MANIFEST_URL:-https://github.com/cert-manager/cert-manager/releases/latest/download/cert-manager.yaml}"
CERT_MANAGER_ACME_SERVER="${CERT_MANAGER_ACME_SERVER:-https://acme-v02.api.letsencrypt.org/directory}"
CERT_MANAGER_SOLVER="${CERT_MANAGER_SOLVER:-http01}"
CERT_MANAGER_DO_API_TOKEN="${CERT_MANAGER_DO_API_TOKEN:-${DO_API_TOKEN:-}}"
CERT_MANAGER_DO_SECRET_NAME="${CERT_MANAGER_DO_SECRET_NAME:-cert-manager-digitalocean-dns}"
INGRESS_NGINX_NAMESPACE="${INGRESS_NGINX_NAMESPACE:-ingress-nginx}"
INGRESS_NGINX_DEPLOYMENT="${INGRESS_NGINX_DEPLOYMENT:-ingress-nginx-controller}"
INGRESS_NGINX_REPLICAS="${INGRESS_NGINX_REPLICAS:-2}"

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

trim_whitespace() {
  local value="$1"
  value="${value#"${value%%[![:space:]]*}"}"
  value="${value%"${value##*[![:space:]]}"}"
  printf '%s' "$value"
}

strip_matching_quotes() {
  local value="$1"
  if [[ ${#value} -ge 2 ]]; then
    if [[ ${value:0:1} == '"' && ${value: -1} == '"' ]]; then
      value="${value:1:${#value}-2}"
    elif [[ ${value:0:1} == "'" && ${value: -1} == "'" ]]; then
      value="${value:1:${#value}-2}"
    fi
  fi
  printf '%s' "$value"
}

load_env_file() {
  if [[ ! -f "$ENV_FILE" ]]; then
    err "Environment file not found: $ENV_FILE"
    exit 1
  fi

  while IFS= read -r raw_line || [[ -n "$raw_line" ]]; do
    local line
    local key
    local value

    line="$(trim_whitespace "$raw_line")"

    if [[ -z "$line" || ${line:0:1} == "#" ]]; then
      continue
    fi

    if [[ "$line" != *=* ]]; then
      continue
    fi

    key="${line%%=*}"
    value="${line#*=}"
    key="$(trim_whitespace "$key")"
    value="$(trim_whitespace "$value")"
    value="$(strip_matching_quotes "$value")"

    if [[ ! "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
      warn "Skipping invalid environment key in $ENV_FILE: $key"
      continue
    fi

    if [[ -n ${!key+x} ]]; then
      continue
    fi

    printf -v "$key" '%s' "$value"
    export "$key"
  done < "$ENV_FILE"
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
  local use_external_database=false
  local use_external_redis=false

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
  else
    use_external_database=true
  fi

  if [[ -z "${REDIS_URL:-}" ]]; then
    REDIS_URL="redis://redis-svc.jxbidding.svc.cluster.local:6379"
    warn "REDIS_URL not set in $ENV_FILE; using in-cluster Redis at redis-svc.jxbidding.svc.cluster.local."
  else
    use_external_redis=true
  fi

  if [[ -z "${JWT_REFRESH_SECRET:-}" ]]; then
    warn "JWT_REFRESH_SECRET not found in $ENV_FILE; defaulting it to JWT_SECRET for Kubernetes deploy."
    JWT_REFRESH_SECRET="$JWT_SECRET"
  fi

  if [[ -z "$public_app_url" ]]; then
    warn "APP_BASE_URL is not set; using placeholder value from k8s/configmap.yaml."
    public_app_url="https://REPLACE_WITH_PUBLIC_APP_URL"
  fi

  PUBLIC_APP_URL="$public_app_url"
  export PUBLIC_APP_URL

  log "Applying config map from environment..."
  kubectl -n "$NAMESPACE" create configmap jxbidding-config \
    --from-literal=NODE_ENV=production \
    --from-literal=BACKEND_PORT=4000 \
    --from-literal=FRONTEND_PORT=3000 \
    --from-literal=PORT=4000 \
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
    --from-literal=REDIS_URL="$REDIS_URL" \
    --from-literal=POSTGRES_DB="$postgres_db" \
    --from-literal=POSTGRES_USER="$postgres_user" \
    --from-literal=POSTGRES_PASSWORD="$postgres_password" \
    --from-literal=JWT_SECRET="$JWT_SECRET" \
    --from-literal=JWT_REFRESH_SECRET="$JWT_REFRESH_SECRET" \
    --from-literal=AUCTION_CREDENTIALS_ENCRYPTION_KEY="$AUCTION_CREDENTIALS_ENCRYPTION_KEY" \
    --dry-run=client -o yaml | kubectl apply -f -

  if [[ "$use_external_database" == true ]]; then
    log "External PostgreSQL configured; skipping in-cluster postgres deployment."
    USE_EXTERNAL_DATABASE=true
  else
    USE_EXTERNAL_DATABASE=false
  fi

  if [[ "$use_external_redis" == true ]]; then
    log "External Redis/Valkey configured; skipping in-cluster redis deployment."
    USE_EXTERNAL_REDIS=true
  else
    USE_EXTERNAL_REDIS=false
  fi
}

apply_registry_pull_secret() {
  local docker_config_dir="${DOCKER_CONFIG:-$HOME/.docker}"
  local docker_config_file="${docker_config_dir}/config.json"

  if [[ ! -f "$docker_config_file" ]]; then
    err "Docker registry config not found at $docker_config_file"
    exit 1
  fi

  log "Applying image pull secret from local Docker config..."
  kubectl -n "$NAMESPACE" create secret generic "$IMAGE_PULL_SECRET_NAME" \
    --type=kubernetes.io/dockerconfigjson \
    --from-file=.dockerconfigjson="$docker_config_file" \
    --dry-run=client -o yaml | kubectl apply -f -
}

resolve_tls_host() {
  if [[ -n "$TLS_HOST" ]]; then
    printf '%s' "$TLS_HOST"
    return 0
  fi

  if [[ -n "${PUBLIC_APP_URL:-}" ]]; then
    printf '%s' "$PUBLIC_APP_URL" | sed -E 's#^[A-Za-z][A-Za-z0-9+.-]*://([^/:]+).*#\1#'
    return 0
  fi

  return 1
}

resolve_ingress_host() {
  local ingress_host="${INGRESS_HOST:-}"

  if [[ -z "$ingress_host" ]] && [[ -n "${PUBLIC_APP_URL:-}" ]]; then
    ingress_host="$(printf '%s' "$PUBLIC_APP_URL" | sed -E 's#^[A-Za-z][A-Za-z0-9+.-]*://([^/:]+).*#\1#')"
  fi

  if [[ -z "$ingress_host" ]]; then
    return 1
  fi

  if [[ "$ingress_host" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || [[ "$ingress_host" == *:* ]]; then
    return 1
  fi

  printf '%s' "$ingress_host"
}

install_cert_manager() {
  if kubectl get crd clusterissuers.cert-manager.io >/dev/null 2>&1; then
    return 0
  fi

  log "Installing cert-manager..."
  kubectl apply -f "$CERT_MANAGER_MANIFEST_URL"

  kubectl -n cert-manager rollout status deployment/cert-manager-webhook --timeout=240s
  kubectl -n cert-manager rollout status deployment/cert-manager-cainjector --timeout=240s
  kubectl -n cert-manager rollout status deployment/cert-manager --timeout=240s
}

apply_cert_manager_issuer() {
  if [[ "$ENABLE_TLS" != "true" || "$TLS_MODE" != "cert-manager" ]]; then
    return 0
  fi

  install_cert_manager

  if [[ -z "$CERT_MANAGER_EMAIL" ]] && kubectl get clusterissuer "$CERT_MANAGER_ISSUER_NAME" >/dev/null 2>&1; then
    return 0
  fi

  if [[ "$CERT_MANAGER_SOLVER" == "dns01-digitalocean" ]]; then
    require_env CERT_MANAGER_DO_API_TOKEN
    kubectl -n cert-manager create secret generic "$CERT_MANAGER_DO_SECRET_NAME" \
      --from-literal=access-token="$CERT_MANAGER_DO_API_TOKEN" \
      --dry-run=client -o yaml | kubectl apply -f -
  fi

  require_env CERT_MANAGER_EMAIL

  log "Applying cert-manager ClusterIssuer ${CERT_MANAGER_ISSUER_NAME}..."
  if [[ "$CERT_MANAGER_SOLVER" == "dns01-digitalocean" ]]; then
    kubectl apply -f - <<EOF
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: ${CERT_MANAGER_ISSUER_NAME}
spec:
  acme:
    email: ${CERT_MANAGER_EMAIL}
    server: ${CERT_MANAGER_ACME_SERVER}
    privateKeySecretRef:
      name: ${CERT_MANAGER_ISSUER_NAME}
    solvers:
      - dns01:
          digitalocean:
            tokenSecretRef:
              name: ${CERT_MANAGER_DO_SECRET_NAME}
              key: access-token
EOF
  else
    kubectl apply -f - <<EOF
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: ${CERT_MANAGER_ISSUER_NAME}
spec:
  acme:
    email: ${CERT_MANAGER_EMAIL}
    server: ${CERT_MANAGER_ACME_SERVER}
    privateKeySecretRef:
      name: ${CERT_MANAGER_ISSUER_NAME}
    solvers:
      - http01:
          ingress:
            ingressClassName: nginx
EOF
  fi
}

apply_domain_ingress() {
  local ingress_host
  local tls_block=""
  local tls_annotations=""
  local cert_manager_annotations=""

  if ! ingress_host="$(resolve_ingress_host)"; then
    if kubectl -n "$NAMESPACE" get ingress jxbidding-ingress-host >/dev/null 2>&1; then
      log "Removing host-specific ingress because no domain host is configured..."
      kubectl -n "$NAMESPACE" delete ingress jxbidding-ingress-host
    fi
    return 0
  fi

  if [[ "$ENABLE_TLS" == "true" ]]; then
    if [[ "$TLS_REDIRECT" == "true" ]]; then
      tls_annotations="
    nginx.ingress.kubernetes.io/force-ssl-redirect: \"true\"
    nginx.ingress.kubernetes.io/ssl-redirect: \"true\""
    else
      tls_annotations="
    nginx.ingress.kubernetes.io/force-ssl-redirect: \"false\"
    nginx.ingress.kubernetes.io/ssl-redirect: \"false\""
    fi
    tls_block="
  tls:
    - hosts:
        - ${ingress_host}
      secretName: ${TLS_SECRET_NAME}"

    if [[ "$TLS_MODE" == "cert-manager" ]]; then
      cert_manager_annotations="
    cert-manager.io/cluster-issuer: \"${CERT_MANAGER_ISSUER_NAME}\""

      if [[ "$CERT_MANAGER_SOLVER" == "http01" ]]; then
        cert_manager_annotations="${cert_manager_annotations}
    acme.cert-manager.io/http01-edit-in-place: \"true\""
      fi
    fi
  fi

  log "Applying host-specific ingress for ${ingress_host}..."
  kubectl apply -f - <<EOF
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: jxbidding-ingress-host
  namespace: ${NAMESPACE}
  annotations:
    nginx.ingress.kubernetes.io/limit-rps: "30"
    nginx.ingress.kubernetes.io/limit-burst-multiplier: "5"
    nginx.ingress.kubernetes.io/affinity: "cookie"
    nginx.ingress.kubernetes.io/affinity-mode: "persistent"
    nginx.ingress.kubernetes.io/session-cookie-name: "jxbidding-affinity"
    nginx.ingress.kubernetes.io/session-cookie-max-age: "900"
    nginx.ingress.kubernetes.io/proxy-read-timeout: "3600"
    nginx.ingress.kubernetes.io/proxy-send-timeout: "3600"
    nginx.ingress.kubernetes.io/proxy-connect-timeout: "60"
    nginx.ingress.kubernetes.io/proxy-body-size: "10m"${tls_annotations}${cert_manager_annotations}
spec:
  ingressClassName: nginx${tls_block}
  rules:
    - host: ${ingress_host}
      http:
        paths:
          - path: /socket.io/
            pathType: ImplementationSpecific
            backend:
              service:
                name: backend-svc
                port:
                  number: 4000
          - path: /api/auction-accounts/copart-live/browserless-viewer-session
            pathType: Prefix
            backend:
              service:
                name: backend-viewer-svc
                port:
                  number: 4000
          - path: /api/auction-accounts/copart-live/browserless-viewer-session/prewarm
            pathType: Prefix
            backend:
              service:
                name: backend-viewer-svc
                port:
                  number: 4000
          - path: /api/auction-accounts/copart-live/browserless-viewer-frame/
            pathType: Prefix
            backend:
              service:
                name: backend-viewer-svc
                port:
                  number: 4000
          - path: /api/auction-accounts/copart-live/browserless-viewer-status/
            pathType: Prefix
            backend:
              service:
                name: backend-viewer-svc
                port:
                  number: 4000
          - path: /api/auction-accounts/copart-live/browserless-viewer-interaction/
            pathType: Prefix
            backend:
              service:
                name: backend-viewer-svc
                port:
                  number: 4000
          - path: /api/auction-accounts/copart-live/browserless-viewer/
            pathType: Prefix
            backend:
              service:
                name: backend-viewer-svc
                port:
                  number: 4000
          - path: /live-bidding/
            pathType: Prefix
            backend:
              service:
                name: backend-svc
                port:
                  number: 4000
          - path: /api/auction-accounts/copart-live/browserless-viewer-ws/
            pathType: Prefix
            backend:
              service:
                name: backend-viewer-svc
                port:
                  number: 4000
          - path: /api/auction-accounts/copart-live/proxy-ws/
            pathType: Prefix
            backend:
              service:
                name: backend-svc
                port:
                  number: 4000
          - path: /api/
            pathType: Prefix
            backend:
              service:
                name: backend-svc
                port:
                  number: 4000
          - path: /
            pathType: Prefix
            backend:
              service:
                name: frontend-svc
                port:
                  number: 3000
EOF
}

apply_ingress_tls() {
  if [[ "$ENABLE_TLS" != "true" ]]; then
    return 0
  fi

  if [[ "$TLS_MODE" == "cert-manager" ]]; then
    log "Skipping direct TLS secret generation because cert-manager manages ${TLS_SECRET_NAME}."
    return 0
  fi

  local tls_host
  local cert_file="$TLS_CERT_FILE"
  local key_file="$TLS_KEY_FILE"
  local temp_dir=""
  local san_type="DNS"

  if ! tls_host="$(resolve_tls_host)" || [[ -z "$tls_host" ]]; then
    err "TLS is enabled, but no TLS host could be resolved. Set TLS_HOST or APP_BASE_URL."
    exit 1
  fi

  if [[ -n "$cert_file" || -n "$key_file" ]]; then
    if [[ -z "$cert_file" || -z "$key_file" ]]; then
      err "TLS_CERT_FILE and TLS_KEY_FILE must be provided together."
      exit 1
    fi
    if [[ ! -f "$cert_file" || ! -f "$key_file" ]]; then
      err "TLS certificate files not found: cert=$cert_file key=$key_file"
      exit 1
    fi
    log "Applying TLS secret from provided certificate files..."
  else
    require_command openssl
    temp_dir="$(mktemp -d)"
    cert_file="$temp_dir/tls.crt"
    key_file="$temp_dir/tls.key"

    if [[ "$tls_host" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
      san_type="IP"
    fi

    log "Generating temporary self-signed TLS certificate for ${tls_host}..."
    openssl req -x509 -nodes -newkey rsa:2048 \
      -keyout "$key_file" \
      -out "$cert_file" \
      -days "$TLS_SELF_SIGNED_DAYS" \
      -subj "/CN=${tls_host}" \
      -addext "subjectAltName = ${san_type}:${tls_host}" >/dev/null 2>&1
  fi

  kubectl -n "$NAMESPACE" create secret tls "$TLS_SECRET_NAME" \
    --cert="$cert_file" \
    --key="$key_file" \
    --dry-run=client -o yaml | kubectl apply -f -

  log "Patching ingress for HTTPS with secret ${TLS_SECRET_NAME}..."
  kubectl -n "$NAMESPACE" patch ingress jxbidding-ingress --type=merge -p "$(cat <<EOF
metadata:
  annotations:
    nginx.ingress.kubernetes.io/force-ssl-redirect: \"true\"
    nginx.ingress.kubernetes.io/ssl-redirect: \"true\"
spec:
  tls:
    - secretName: ${TLS_SECRET_NAME}
EOF
)"

  if [[ -n "$temp_dir" ]]; then
    rm -rf "$temp_dir"
  fi
}

apply_ingress_controller_ha() {
  if ! kubectl -n "$INGRESS_NGINX_NAMESPACE" get deployment "$INGRESS_NGINX_DEPLOYMENT" >/dev/null 2>&1; then
    warn "Ingress controller deployment ${INGRESS_NGINX_NAMESPACE}/${INGRESS_NGINX_DEPLOYMENT} not found; skipping HA patch."
    return 0
  fi

  log "Patching ingress controller for multi-node HA..."
  kubectl -n "$INGRESS_NGINX_NAMESPACE" patch deployment "$INGRESS_NGINX_DEPLOYMENT" --type=merge -p "$(cat <<EOF
spec:
  replicas: ${INGRESS_NGINX_REPLICAS}
  template:
    spec:
      affinity:
        podAntiAffinity:
          preferredDuringSchedulingIgnoredDuringExecution:
            - weight: 100
              podAffinityTerm:
                labelSelector:
                  matchLabels:
                    app.kubernetes.io/component: controller
                    app.kubernetes.io/instance: ingress-nginx
                    app.kubernetes.io/name: ingress-nginx
                topologyKey: kubernetes.io/hostname
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: kubernetes.io/hostname
          whenUnsatisfiable: ScheduleAnyway
          labelSelector:
            matchLabels:
              app.kubernetes.io/component: controller
              app.kubernetes.io/instance: ingress-nginx
              app.kubernetes.io/name: ingress-nginx
EOF
)"

  kubectl -n "$INGRESS_NGINX_NAMESPACE" rollout status deployment/"$INGRESS_NGINX_DEPLOYMENT" --timeout=240s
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

  log "Applying backend service account and observability RBAC..."
  kubectl apply -f k8s/backend-rbac.yaml

  apply_registry_pull_secret
  apply_runtime_config

  if [[ "${USE_EXTERNAL_DATABASE:-false}" != true ]]; then
    log "Deploying PostgreSQL..."
    kubectl apply -f k8s/postgres.yaml
  fi

  if [[ "${USE_EXTERNAL_REDIS:-false}" != true ]]; then
    log "Deploying Redis..."
    kubectl apply -f k8s/redis.yaml
  else
    log "Removing in-cluster Redis StatefulSet and Service..."
    kubectl delete -f k8s/redis.yaml --ignore-not-found
  fi

  log "Deploying Browserless..."
  kubectl apply -f k8s/browserless.yaml

  if [[ "${USE_EXTERNAL_DATABASE:-false}" != true ]]; then
    log "Waiting for PostgreSQL to be ready..."
    kubectl -n "${NAMESPACE}" rollout status statefulset/postgres --timeout=180s
  fi

  if [[ "${USE_EXTERNAL_REDIS:-false}" != true ]]; then
    log "Waiting for Redis to be ready..."
    kubectl -n "${NAMESPACE}" rollout status statefulset/redis --timeout=120s
  fi

  log "Deploying backend..."
  kubectl apply -f k8s/backend.yaml

  log "Deploying frontend..."
  kubectl apply -f k8s/frontend.yaml

  log "Applying ingress rules..."
  kubectl apply -f k8s/ingress.yaml

  apply_ingress_tls
  apply_cert_manager_issuer
  apply_domain_ingress
  apply_ingress_controller_ha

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
