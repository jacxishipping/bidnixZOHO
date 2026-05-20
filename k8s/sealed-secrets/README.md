# Sealed Secrets (Bitnami)

We commit our **encrypted** secrets to git as `SealedSecret` resources and
let the in-cluster `sealed-secrets-controller` decrypt them into real
`Secret`s at apply-time. This means `k8s/secrets.yaml` (a plaintext
`Secret`) is **no longer applied directly** — it is only kept as a local
template that you re-seal whenever a value changes.

## One-time cluster install

```bash
helm repo add sealed-secrets https://bitnami-labs.github.io/sealed-secrets
helm repo update

helm upgrade --install sealed-secrets sealed-secrets/sealed-secrets \
  --namespace kube-system \
  --set fullnameOverride=sealed-secrets-controller

# Verify the controller is healthy and exposes its public cert.
kubectl -n kube-system rollout status deploy/sealed-secrets-controller
kubeseal --fetch-cert \
  --controller-name=sealed-secrets-controller \
  --controller-namespace=kube-system \
  > k8s/sealed-secrets/pub-cert.pem
```

Commit `pub-cert.pem` — it is the **public** half of the sealing key and
is safe to share. Developers use it to seal new secrets offline without
needing cluster access.

## Install `kubeseal` locally

- macOS: `brew install kubeseal`
- Windows: `choco install kubeseal` _or_ `winget install kubeseal`
- Linux: download from the [releases page](https://github.com/bitnami-labs/sealed-secrets/releases)

## Sealing a new / rotated secret

1. Edit `k8s/secrets.yaml` locally with the new value(s). **Do not commit
   this file** — it is in `.gitignore`.
2. Run the helper script:

   ```bash
   # Linux / macOS
   ./scripts/seal-secret.sh k8s/secrets.yaml k8s/sealed-secrets/secrets-sealed.yaml

   # Windows (PowerShell)
   ./scripts/seal-secret.ps1 -InputPath k8s/secrets.yaml -OutputPath k8s/sealed-secrets/secrets-sealed.yaml
   ```

3. Commit `k8s/sealed-secrets/secrets-sealed.yaml`. The deploy workflow
   applies it; the controller emits the real `Secret` named `jxbidding-secrets`
   in-cluster.

## Rotating the sealing key

```bash
# Force a fresh key (old SealedSecrets keep working — controller keeps
# previous keys around for decryption).
kubectl -n kube-system delete pod -l name=sealed-secrets-controller
kubeseal --fetch-cert > k8s/sealed-secrets/pub-cert.pem
# Re-seal every secret with the new cert and commit.
```

See [the Bitnami docs](https://github.com/bitnami-labs/sealed-secrets) for
full key-management guidance, including offline backup of the sealing
private key.
