# JXBidding Runbook

Operational reference for on-call. Keep this file current — any incident
that required an undocumented step ends with a PR that adds that step here.

## 1. System overview

```mermaid
flowchart LR
    subgraph Clients
        Web[Web browser]
        Mobile[Expo mobile app]
    end

    subgraph Edge[DOKS edge]
        Ing[ingress-nginx]
    end

    subgraph App[jxbidding namespace]
        FE[frontend\nNext.js standalone\n3 replicas]
        BE[backend\nNestJS\n3 replicas + HPA]
        BR[browserless\nheadless Chrome pool]
        PG[(postgres\nPVC, daily Velero)]
        RD[(redis\nQueues + Socket.IO adapter\n+ idempotency cache)]
    end

    subgraph Obs[Observability]
        Prom[Prometheus]
        Sentry[Sentry SaaS]
    end

    Web --> Ing
    Mobile --> Ing
    Ing -->|/api, /socket.io| BE
    Ing -->|/| FE
    FE -->|SSR fetch| BE
    BE --> PG
    BE --> RD
    BE --> BR
    BE -.metrics.-> Prom
    BE -.events.-> Sentry
    FE -.events.-> Sentry
    Mobile -.events.-> Sentry
```

| Component   | Image                                               | Port | Notes                                        |
| ----------- | --------------------------------------------------- | ---- | -------------------------------------------- |
| frontend    | `registry.digitalocean.com/bidnix/frontend`         | 3000 | Next.js standalone output                    |
| backend     | `registry.digitalocean.com/bidnix/backend`          | 4000 | NestJS + Socket.IO Redis adapter             |
| browserless | `ghcr.io/browserless/chromium`                      | 3000 | Used by scraping / live-feed                 |
| postgres    | `postgres:16-alpine`                                | 5432 | PVC, backed up nightly by Velero → DO Spaces |
| redis       | `redis:7-alpine`                                    | 6379 | BullMQ + WebSocket pub/sub + idem cache      |

## 2. Standard deploy

Push to `main` → `.github/workflows/k8s-deploy.yml`:

1. Build & push `frontend` / `backend` images tagged `<sha7>-<run#>`.
2. Trivy scans both images; fails on HIGH/CRITICAL.
3. `doctl kubernetes cluster kubeconfig save jxbidding-cluster`.
4. `kubectl set image deploy/backend backend=…` (and `prisma-migrate=…` if
   the init container is present).
5. `kubectl set image deploy/frontend frontend=…`.
6. `kubectl rollout status` for both, 10 min timeout.

The Prisma `migrate deploy` initContainer runs new SQL migrations
automatically on every pod start — no manual `prisma migrate` step needed.

### Manual deploy

```bash
gh workflow run k8s-deploy.yml -f image_tag=<sha7>-<run>
```

## 3. Rollback

```bash
kubectl -n jxbidding rollout history deploy/backend
kubectl -n jxbidding rollout undo    deploy/backend           # last good
kubectl -n jxbidding rollout undo    deploy/backend --to-revision=42
# Same for deploy/frontend.
```

If a bad migration shipped, **also restore the DB** (§5) before rolling
forward again — `migrate deploy` is forward-only.

## 4. Common incidents

### 4.1 Backend pods CrashLoopBackOff right after deploy

1. `kubectl -n jxbidding describe pod -l app=backend | tail -50` — look at
   the init container exit code.
2. If `prisma-migrate` failed, check `kubectl logs <pod> -c prisma-migrate`.
   Fix the migration or roll back as in §3.
3. If the main container is the one crashing, `kubectl logs <pod>`. Most
   common cause is missing/renamed env var — check `kubectl get cm
   jxbidding-config -o yaml` and the sealed secret.

### 4.2 5xx spike, healthy pods

1. Sentry → recent issues, sort by event count.
2. Grafana → `rate(http_requests_total{status=~"5.."}[5m])` per route.
3. If a single endpoint, check recent commits; consider `rollout undo`.

### 4.3 Bids look "stuck" / WebSockets not updating

Likely the Redis Socket.IO adapter lost its pub/sub link.

```bash
kubectl -n jxbidding exec deploy/redis -- redis-cli ping
kubectl -n jxbidding logs deploy/backend | grep -i 'redis\|adapter\|socket' | tail
```

Restart backend if the adapter logged a permanent error:

```bash
kubectl -n jxbidding rollout restart deploy/backend
```

### 4.4 BullMQ workers backed up

```bash
kubectl -n jxbidding exec deploy/redis -- redis-cli --scan --pattern 'bull:*:wait' | head
kubectl -n jxbidding exec deploy/redis -- redis-cli xlen bull:<queue>:wait
```

If a single queue is jammed, inspect failed jobs via the admin UI; clear
with caution.

### 4.5 Browserless OOM

`kubectl -n jxbidding top pod -l app=browserless` — if RSS is at the limit:

```bash
kubectl -n jxbidding rollout restart deploy/browserless
```

Long-term fix: bump `resources.limits.memory` in
[k8s/browserless.yaml](k8s/browserless.yaml) and reduce
`MAX_CONCURRENT_SESSIONS`.

### 4.6 Copart scraping returns empty live-feed

1. `kubectl -n jxbidding logs deploy/backend | grep -i copart | tail -50`.
2. Check the auction account credentials secret is current:
   `kubectl -n jxbidding get sealedsecret jxbidding-secrets`.
3. Try the diagnostic endpoint from inside the cluster:
   `kubectl -n jxbidding exec deploy/backend -- curl -s localhost:4000/api/diagnostics/copart`.

### 4.7 Sentry alert: "Idempotency cache poisoned"

The interceptor refuses to replay a malformed cache entry. Clear the key:

```bash
kubectl -n jxbidding exec deploy/redis -- redis-cli DEL 'idem:<METHOD>:<user>:<route>:<key>'
```

Then ask the caller to retry with the same `Idempotency-Key`.

## 5. Backups & restore

Velero backs the `jxbidding` namespace + persistent volumes up nightly to
DO Spaces (see [k8s/velero/](k8s/velero/)).

```bash
velero backup get
velero restore create --from-backup jxbidding-daily-<DATE>
```

For Postgres-only restore use `pg_restore` against the Velero-captured PV
snapshot — never `truncate` and re-import production while traffic is live.

## 6. Secrets rotation

Sealed Secrets workflow (see [k8s/sealed-secrets/](k8s/sealed-secrets/)):

```bash
# 1. Update the raw secret locally (never commit raw/)
vim k8s/sealed-secrets/raw/jxbidding-secrets.yaml

# 2. Seal it (controller pub key must be installed once via deploy.sh)
kubeseal --controller-namespace kube-system \
  --controller-name sealed-secrets-controller \
  --format yaml \
  < k8s/sealed-secrets/raw/jxbidding-secrets.yaml \
  > k8s/sealed-secrets/jxbidding-secrets.yaml

# 3. Commit only the sealed file, push.
git add k8s/sealed-secrets/jxbidding-secrets.yaml
git commit -m "chore(secrets): rotate JWT signing key"
git push
```

Argo CD (once enabled) — or the k8s-deploy workflow — reconciles it.
Then `kubectl rollout restart deploy/backend` to pick up new env vars.

## 7. PR preview environments

Every open PR gets `jxbidding-pr-<N>` on the same cluster via
[`.github/workflows/pr-preview.yml`](.github/workflows/pr-preview.yml).
Tear-down is automatic on PR close. To force teardown:

```bash
kubectl delete namespace jxbidding-pr-<N>
```

## 8. On-call escalation

1. Acknowledge the page (PagerDuty / Sentry alert).
2. Post a short status to `#incident` within 5 minutes:
   `INVESTIGATING <one-line symptom>`.
3. Mitigate first (rollback, restart, scale), root-cause after.
4. Open a post-incident issue with the `incident` label; link it from this
   runbook if it changes any procedure.

## 9. Useful one-liners

```bash
# Tail logs from all backend pods
kubectl -n jxbidding logs -l app=backend -f --tail=100 --max-log-requests=10

# Get into a backend shell (avoid mutating state)
kubectl -n jxbidding exec -it deploy/backend -- sh

# Port-forward Prometheus locally
kubectl -n monitoring port-forward svc/prometheus-server 9090:80

# Render the OpenAPI spec from a running backend
curl -s http://localhost:4000/api/docs-json | jq '.info'
```
