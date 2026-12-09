import {
  ACCESS_TOKEN_INVALID_AFTER_TTL_SECONDS,
  REVOKED_SESSION_TTL_SECONDS,
  getAccessTokenInvalidAfterKey,
  getRevokedSessionKey,
} from './session-invalidation';

describe('session invalidation keys', () => {
  it('exposes long-lived TTLs for both markers', () => {
    expect(ACCESS_TOKEN_INVALID_AFTER_TTL_SECONDS).toBe(35 * 24 * 60 * 60);
    expect(REVOKED_SESSION_TTL_SECONDS).toBe(2 * 24 * 60 * 60);
  });

  it('namespaces the access-token marker per user', () => {
    expect(getAccessTokenInvalidAfterKey('user-1')).toBe('auth:access-token-invalid-after:user-1');
    expect(getAccessTokenInvalidAfterKey('user-2')).toBe('auth:access-token-invalid-after:user-2');
  });

  it('namespaces the revoked-session marker per session', () => {
    expect(getRevokedSessionKey('session-1')).toBe('auth:revoked-session:session-1');
  });
});
