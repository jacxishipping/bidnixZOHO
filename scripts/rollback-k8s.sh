#!/usr/bin/env bash
set -euo pipefail

NAMESPACE="${NAMESPACE:-jxbidding-prod}"
KUBECONFIG_PATH="${KUBECONFIG_PATH:-$HOME/.kube/config}"

export PATH="$HOME/.local/bin:$PATH"
if [[ -f "$KUBECONFIG_PATH" ]]; then
  export KUBECONFIG="$KUBECONFIG_PATH"
fi

for deployment in jxbidding-api jxbidding-worker jxbidding-scheduler jxbidding-browserless; do
  echo "Rolling back ${deployment}..."
  kubectl -n "$NAMESPACE" rollout undo deploy/"$deployment"
  kubectl -n "$NAMESPACE" rollout status deploy/"$deployment" --timeout=300s
done

echo "Rollback complete."
kubectl -n "$NAMESPACE" get pods -o wide
