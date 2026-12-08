import {
  buildSyncLockValue,
  COPART_SYNC_LOCK_STALE_AFTER_MS,
  isSyncLockStale,
  parseSyncLockHeartbeatTimestamp,
  syncLockKey,
} from './copart-sync-lock';

describe('copart-sync-lock', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('namespaces the lock key per account', () => {
    expect(syncLockKey('account-1')).toBe('auction-sync-lock:account-1');
  });

  it('encodes the owner and the acquisition time in the lock value', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-01-02T03:04:05.000Z'));

    expect(buildSyncLockValue('owner-1')).toBe(
      `owner-1|${new Date('2026-01-02T03:04:05.000Z').getTime()}`,
    );
  });

  it('reads the heartbeat timestamp from the owner format', () => {
    expect(parseSyncLockHeartbeatTimestamp('owner-1|1700000000000')).toBe(1700000000000);
    expect(parseSyncLockHeartbeatTimestamp('owner-1|not-a-number')).toBeNull();
  });

  it('falls back to parsing a raw date value', () => {
    expect(parseSyncLockHeartbeatTimestamp('2026-01-02T03:04:05.000Z')).toBe(
      new Date('2026-01-02T03:04:05.000Z').getTime(),
    );
    expect(parseSyncLockHeartbeatTimestamp('garbage')).toBeNull();
    expect(parseSyncLockHeartbeatTimestamp(null)).toBeNull();
  });

  it('treats a lock as stale only after the stale window has elapsed', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-01-02T03:10:00.000Z'));
    const now = Date.now();

    expect(isSyncLockStale(`owner-1|${now}`)).toBe(false);
    expect(isSyncLockStale(`owner-1|${now - COPART_SYNC_LOCK_STALE_AFTER_MS - 1}`)).toBe(true);
  });

  it('never treats an unparseable or missing lock as stale', () => {
    expect(isSyncLockStale(null)).toBe(false);
    expect(isSyncLockStale('garbage')).toBe(false);
  });
});
