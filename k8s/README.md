# Kubernetes Base Manifests

This directory contains a concrete Kubernetes base for the production backend topology currently represented by `docker-compose.gcloud.yml`.

## Scope

- Deploys the NestJS API, queue worker, scheduler, Browserless, and optional in-cluster Redis.
- Assumes the Next.js frontend remains on Vercel.
- Assumes PostgreSQL remains external.

## Apply order

```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/secret.template.yaml
kubectl apply -f k8s/clusterissuer.yaml
kubectl apply -f k8s/redis.yaml
kubectl apply -f k8s/browserless.yaml
kubectl apply -f k8s/migrate-job.yaml
kubectl apply -f k8s/api.yaml
kubectl apply -f k8s/worker.yaml
kubectl apply -f k8s/scheduler.yaml
kubectl apply -f k8s/ingress.yaml
```

## Notes

- The ingress host is set to `server.bidnix.io`, matching the current Vercel/backend docs.
- The ingress is configured for Traefik, which is the default ingress controller in a k3s-based single-node cluster.
- The TLS secret name is set to `server-bidnix-io-tls`; change it if your ingress controller or cert workflow uses a different secret name.
- Replace placeholder values in `secret.template.yaml` before applying it. Real secrets should not be committed to the repo.
- The `clusterissuer.yaml` manifest assumes `cert-manager` is installed and uses Let's Encrypt production for `jacxishipping@gmail.com`.
- If you use managed Redis, remove `k8s/redis.yaml` and set `REDIS_URL` in the Secret to the managed Redis endpoint.
- Browserless uses `strategy: Recreate` so updates can succeed on a single-node cluster without requiring temporary extra CPU for a surge pod.
- The scheduler is intentionally split from the worker so cron jobs stay single-replica.
- The current requests/limits are tuned to fit the existing single-node server cutover. Revisit them before scaling Browserless or increasing worker concurrency.
- The production base is tuned for up to 4 parallel sync jobs overall. Per-dealer Browserless capacity is set to 2 sessions at a time, with total Browserless concurrency capped at 4.
- The API probes use `/api/health/live` and `/api/health/ready`.
- Browserless is internal-only and is exposed to the backend via the cluster service `ws://jxbidding-browserless:3000`.
- The Browserless probes call `/json/version?token=...`, matching the token-protected health behavior used in Docker.
- The migration job should be run before the API rollout. The API pods are configured with `SKIP_STARTUP_MIGRATIONS=true`.

## Helper scripts

- `scripts/deploy-k8s.sh` builds the backend image, refreshes the runtime secret from `.env.gcloud`, applies the production overlay, reruns migrations, and waits for the rollouts.
- `scripts/deploy-k8s.sh --config-only` skips the image build/import and migration job, then reapplies config/secrets and restarts the workloads. Use it for ConfigMap, Secret, or env-only changes.
- `scripts/deploy-k8s.sh` renders the production overlay with `kubectl kustomize --load-restrictor=LoadRestrictionsNone` so the overlay can reference the shared base files under `k8s/`.
- `scripts/deploy-server.ps1` is the Windows-first wrapper for production deploys. It archives the selected Git ref, uploads it to the VM, extracts it into `~/jxbidding`, runs `scripts/deploy-k8s.sh`, and can optionally follow with `scripts/status-k8s.sh` via `-ShowStatus`.
- `scripts/status-k8s.sh` prints node, pod, ingress, certificate, and public health status.
- `scripts/rollback-k8s.sh` rolls the API, worker, scheduler, and Browserless deployments back to their prior ReplicaSets.
- `scripts/migrate-to-k3s.sh` prepares a host-native `k3s` migration, but if sudo is configured to prompt for a password you should authenticate in the server shell first with `sudo -v` and then run the script there.

### Example deploy commands

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-server.ps1 -ShowStatus
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-server.ps1 -ConfigOnly -ShowStatus
```
