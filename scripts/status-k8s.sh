#!/usr/bin/env bash
set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAMESPACE="${NAMESPACE:-jxbidding-prod}"
KUBECONFIG_PATH="${KUBECONFIG_PATH:-$HOME/.kube/config}"
WORKER_DEPLOYMENT="${WORKER_DEPLOYMENT:-jxbidding-worker}"

export PATH="$HOME/.local/bin:$PATH"
if [[ -f "$KUBECONFIG_PATH" ]]; then
	export KUBECONFIG="$KUBECONFIG_PATH"
fi

wait_for_public_health() {
	local url="${1}"
	local attempts="${2:-6}"
	local delay_seconds="${3:-3}"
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

cd "$ROOT_DIR"

worker_pod="$(kubectl -n "$NAMESPACE" get pod -l app="$WORKER_DEPLOYMENT" -o jsonpath='{.items[0].metadata.name}')"

kubectl get nodes -o wide
printf '\n'
kubectl -n "$NAMESPACE" get pods,svc,ingress,certificate -o wide
printf '\n'
echo "Config values:"
kubectl -n "$NAMESPACE" get configmap jxbidding-app-config -o jsonpath='{.data.AUCTION_SYNC_WORKER_CONCURRENCY}{"\n"}' | awk '{print "  AUCTION_SYNC_WORKER_CONCURRENCY=" $0}'
kubectl -n "$NAMESPACE" get configmap jxbidding-app-config -o jsonpath='{.data.BROWSERLESS_CONCURRENT}{"\n"}' | awk '{print "  BROWSERLESS_CONCURRENT=" $0}'
kubectl -n "$NAMESPACE" get configmap jxbidding-app-config -o jsonpath='{.data.BROWSERLESS_DEALER_CONCURRENT}{"\n"}' | awk '{print "  BROWSERLESS_DEALER_CONCURRENT=" $0}'
printf '\n'
echo "Worker startup concurrency log:"
kubectl -n "$NAMESPACE" logs "$worker_pod" --tail=120 | grep -i 'Auction sync worker concurrency set to' || true
printf '\n'
echo "Live queue counts and Browserless lease pressure:"
status_probe_js='const { Queue } = require("bullmq"); const IORedis = require("ioredis"); (async () => { const redisUrl = process.env.REDIS_URL; if (!redisUrl) throw new Error("REDIS_URL is not set in the worker pod"); const redis = new IORedis(redisUrl, { maxRetriesPerRequest: null }); const syncQueue = new Queue("auction-sync", { connection: redis.duplicate() }); const bidQueue = new Queue("copart-bid", { connection: redis.duplicate() }); try { const [syncCounts, bidCounts, leaseKeys] = await Promise.all([syncQueue.getJobCounts("active", "waiting", "delayed", "failed", "completed", "paused"), bidQueue.getJobCounts("active", "waiting", "delayed", "failed", "completed", "paused"), redis.keys("browserless:dealer:*:leases")]); const leases = []; for (const key of leaseKeys.sort()) { const [value, ttl] = await Promise.all([redis.get(key), redis.ttl(key)]); const match = /^browserless:dealer:([^:]+):leases$/.exec(key); if (!match) continue; leases.push({ dealerId: match[1], activeSessions: Number(value || 0), ttlSeconds: ttl }); } console.log("  sync queue:", JSON.stringify(syncCounts)); console.log("  bid queue: ", JSON.stringify(bidCounts)); if (!leases.length) { console.log("  browserless leases: none"); } else { console.log("  browserless leases:"); for (const lease of leases) { console.log(`    dealer=${lease.dealerId} activeSessions=${lease.activeSessions} ttlSeconds=${lease.ttlSeconds}`); } } } finally { await Promise.allSettled([syncQueue.close(), bidQueue.close(), redis.quit()]); } })().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); });'
status_probe_stderr="$(mktemp)"
trap 'rm -f "$status_probe_stderr"' RETURN
if command -v timeout >/dev/null 2>&1; then
	if ! timeout 20s kubectl -n "$NAMESPACE" exec --request-timeout=15s "$worker_pod" -- node -e "$status_probe_js" 2>"$status_probe_stderr"
	then
		echo "  warning: unable to collect live queue counts from worker pod"
	fi
else
	if ! kubectl -n "$NAMESPACE" exec --request-timeout=15s "$worker_pod" -- node -e "$status_probe_js" 2>"$status_probe_stderr"
	then
		echo "  warning: unable to collect live queue counts from worker pod"
	fi
fi
if [[ -s "$status_probe_stderr" ]]; then
	grep -vi 'Unknown stream id' "$status_probe_stderr" >&2 || true
fi
printf '\n'
wait_for_public_health "https://server.bidnix.io/api/health/ready"
printf '\n'
