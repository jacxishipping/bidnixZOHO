#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env.gcloud}"
NAMESPACE="${NAMESPACE:-jxbidding-prod}"
K3S_VERSION="${K3S_VERSION:-v1.30.4+k3s1}"
KUBECONFIG_PATH="${KUBECONFIG_PATH:-$HOME/.kube/config}"

export PATH="$HOME/.local/bin:$PATH"

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1" >&2
    exit 1
  fi
}

require_command curl
require_command docker
require_command kubectl
require_command grep
require_command cut
require_command systemctl

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing env file: $ENV_FILE" >&2
  exit 1
fi

if [[ "$(id -u)" -ne 0 ]]; then
  if ! sudo -n true >/dev/null 2>&1; then
    echo "This script needs root-level k3s install access. Run 'sudo -v' in the server shell first, then rerun this script." >&2
    exit 1
  fi
  SUDO="sudo"
else
  SUDO=""
fi

cd "$ROOT_DIR"

echo "Stopping k3d cluster if present..."
if command -v k3d >/dev/null 2>&1; then
  k3d cluster delete jxbidding || true
fi

echo "Installing k3s..."
curl -sfL https://get.k3s.io | ${SUDO} INSTALL_K3S_VERSION="$K3S_VERSION" sh -s - --write-kubeconfig-mode 644 --disable traefik

mkdir -p "$HOME/.kube"
${SUDO} cp /etc/rancher/k3s/k3s.yaml "$KUBECONFIG_PATH"
${SUDO} chown "$(id -u):$(id -g)" "$KUBECONFIG_PATH"

host_ip="$(hostname -I | awk '{print $1}')"
if [[ -z "$host_ip" ]]; then
  echo "Could not determine host IP for kubeconfig rewrite." >&2
  exit 1
fi

sed -i "s/127.0.0.1/${host_ip}/" "$KUBECONFIG_PATH"
export KUBECONFIG="$KUBECONFIG_PATH"

kubectl get nodes -o wide

echo "Installing cert-manager..."
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.15.3/cert-manager.yaml
kubectl -n cert-manager rollout status deploy/cert-manager --timeout=300s
kubectl -n cert-manager rollout status deploy/cert-manager-cainjector --timeout=300s
kubectl -n cert-manager rollout status deploy/cert-manager-webhook --timeout=300s

echo "Installing Traefik ingress controller..."
kubectl create namespace traefik --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f https://raw.githubusercontent.com/traefik/traefik/v3.1/docs/content/reference/dynamic-configuration/kubernetes-crd-definition-v1.yml
kubectl apply -f https://raw.githubusercontent.com/traefik/traefik/v3.1/docs/content/reference/dynamic-configuration/kubernetes-crd-rbac.yml
kubectl apply -f https://raw.githubusercontent.com/traefik/traefik/v3.1/docs/content/reference/dynamic-configuration/kubernetes-ingress-rbac.yml
cat <<'EOF' | kubectl apply -f -
apiVersion: apps/v1
kind: Deployment
metadata:
  name: traefik
  namespace: traefik
spec:
  replicas: 1
  selector:
    matchLabels:
      app: traefik
  template:
    metadata:
      labels:
        app: traefik
    spec:
      serviceAccountName: traefik
      containers:
        - name: traefik
          image: traefik:v3.1
          args:
            - --providers.kubernetesingress=true
            - --entrypoints.web.address=:80
            - --entrypoints.websecure.address=:443
            - --api.dashboard=true
          ports:
            - name: web
              containerPort: 80
            - name: websecure
              containerPort: 443
---
apiVersion: v1
kind: Service
metadata:
  name: traefik
  namespace: traefik
spec:
  type: LoadBalancer
  selector:
    app: traefik
  ports:
    - name: web
      port: 80
      targetPort: web
    - name: websecure
      port: 443
      targetPort: websecure
EOF

kubectl -n traefik rollout status deploy/traefik --timeout=300s

echo "Importing backend image into k3s..."
docker build -f Dockerfile.backend -t jxbidding-backend:latest .
docker save jxbidding-backend:latest | ${SUDO} k3s ctr images import -

echo "Deploying app manifests..."
"$ROOT_DIR/scripts/deploy-k8s.sh"

echo "k3s migration complete."
