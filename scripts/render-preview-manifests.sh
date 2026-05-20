#!/usr/bin/env bash
# Render the production manifests into an ephemeral PR namespace.
# Reads NS, IMAGE_TAG, REGISTRY, REGISTRY_NAMESPACE from env.
#
# We intentionally skip:
#   - namespace.yaml      (we create the PR namespace ourselves)
#   - hpa.yaml / pdb.yaml (single-replica previews, no autoscaling)
#   - network-policies.yaml (ingress namespace selectors don't match)
#   - sealed-secrets/     (reuse the production secrets via cross-ns? no —
#                          previews get a dedicated copy: see secrets-clone)
#   - velero/             (backups don't apply to ephemeral envs)
#   - ingress.yaml        (PR-specific host below)
set -euo pipefail

: "${NS:?NS is required (e.g. jxbidding-pr-42)}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
: "${REGISTRY:=registry.digitalocean.com}"
: "${REGISTRY_NAMESPACE:=bidnix}"
: "${PR_HOST:?PR_HOST is required (e.g. pr-42.preview.bidnix.io)}"

OUT="${OUT:-.preview-rendered}"
rm -rf "$OUT"
mkdir -p "$OUT"

SKIP_REGEX='(namespace|hpa|pdb|ingress|network-policies)\.yaml$'

for f in k8s/*.yaml; do
  base="$(basename "$f")"
  if [[ "$base" =~ $SKIP_REGEX ]]; then
    continue
  fi
  # Swap namespace + force single replica + pin to PR image tag.
  sed \
    -e "s|namespace: jxbidding\$|namespace: ${NS}|g" \
    -e "s|replicas: [0-9]\+|replicas: 1|g" \
    -e "s|${REGISTRY}/${REGISTRY_NAMESPACE}/backend:[^\"[:space:]]*|${REGISTRY}/${REGISTRY_NAMESPACE}/backend:${IMAGE_TAG}|g" \
    -e "s|${REGISTRY}/${REGISTRY_NAMESPACE}/frontend:[^\"[:space:]]*|${REGISTRY}/${REGISTRY_NAMESPACE}/frontend:${IMAGE_TAG}|g" \
    "$f" > "${OUT}/${base}"
done

# Per-PR namespace + ingress.
cat > "${OUT}/000-namespace.yaml" <<EOF
apiVersion: v1
kind: Namespace
metadata:
  name: ${NS}
  labels:
    app.kubernetes.io/part-of: jxbidding
    jxbidding.io/preview: "true"
    jxbidding.io/pr: "${NS##*-}"
EOF

cat > "${OUT}/zz-ingress.yaml" <<EOF
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: jxbidding-preview
  namespace: ${NS}
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/proxy-body-size: 25m
spec:
  ingressClassName: nginx
  rules:
    - host: ${PR_HOST}
      http:
        paths:
          - path: /api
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
  tls:
    - hosts: [${PR_HOST}]
      secretName: jxbidding-preview-tls
EOF

echo "Rendered $(ls "$OUT" | wc -l) manifests into ${OUT}/"
