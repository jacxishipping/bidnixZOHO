#!/usr/bin/env bash
# Seals a plaintext Kubernetes Secret manifest into a SealedSecret using
# the public cert checked into k8s/sealed-secrets/pub-cert.pem.
#
# Usage:
#   ./scripts/seal-secret.sh <input-secret.yaml> <output-sealed.yaml>
set -euo pipefail

INPUT=${1:?input plaintext Secret yaml is required}
OUTPUT=${2:?output SealedSecret yaml path is required}
CERT=${SEAL_CERT:-k8s/sealed-secrets/pub-cert.pem}

if ! command -v kubeseal >/dev/null 2>&1; then
  echo "kubeseal not found on PATH. See k8s/sealed-secrets/README.md" >&2
  exit 1
fi

if [[ ! -f "$CERT" ]]; then
  echo "Public cert $CERT missing. Run 'kubeseal --fetch-cert > $CERT'." >&2
  exit 1
fi

kubeseal --format yaml --cert "$CERT" < "$INPUT" > "$OUTPUT"
echo "Sealed $INPUT -> $OUTPUT"
