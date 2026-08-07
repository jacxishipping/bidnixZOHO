#!/usr/bin/env bash
set -euo pipefail

KUBECONFIG_PATH="${KUBECONFIG_PATH:-$HOME/.kube/config}"

if [[ ! -f "$KUBECONFIG_PATH" ]]; then
  echo "Kubeconfig not found: $KUBECONFIG_PATH" >&2
  exit 1
fi

host_ip="$(hostname -I | awk '{print $1}')"
if [[ -z "$host_ip" ]]; then
  echo "Could not determine host IP." >&2
  exit 1
fi

sed -i "s#https://\$(hostname -I | awk '{print \$1}'):6443#https://${host_ip}:6443#g" "$KUBECONFIG_PATH"
sed -i "s#https://127.0.0.1:6443#https://${host_ip}:6443#g" "$KUBECONFIG_PATH"

echo "Updated kubeconfig server:" 
grep 'server:' "$KUBECONFIG_PATH"

export KUBECONFIG="$KUBECONFIG_PATH"
kubectl get nodes -o wide