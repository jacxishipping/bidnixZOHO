export const COPART_SYNC_LOCK_STALE_AFTER_MS = 5 * 60 * 1000;

export function syncLockKey(accountId: string): string {
  return `auction-sync-lock:${accountId}`;
}

export function buildSyncLockValue(owner: string): string {
  return `${owner}|${Date.now()}`;
}

export function parseSyncLockHeartbeatTimestamp(lockValue: string | null): number | null {
  if (!lockValue) {
    return null;
  }

  if (lockValue.includes('|')) {
    const [, rawTimestamp] = lockValue.split('|', 2);
    const parsed = Number.parseInt(rawTimestamp, 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const parsedDate = Date.parse(lockValue);

  return Number.isNaN(parsedDate) ? null : parsedDate;
}

export function isSyncLockStale(lockValue: string | null): boolean {
  const heartbeatTimestamp = parseSyncLockHeartbeatTimestamp(lockValue);

  if (!heartbeatTimestamp) {
    return false;
  }

  return Date.now() - heartbeatTimestamp > COPART_SYNC_LOCK_STALE_AFTER_MS;
}
