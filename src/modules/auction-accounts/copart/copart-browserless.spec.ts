import {
  BROWSERLESS_PREWARM_TTL_MS,
  describeBrowserlessError,
  normalizeBrowserlessTokenCandidate,
  redactToken,
  resolveBrowserlessViewerPrewarmExpiry,
} from './copart-browserless';

describe('normalizeBrowserlessTokenCandidate', () => {
  it('returns null for missing or blank values', () => {
    expect(normalizeBrowserlessTokenCandidate(undefined)).toBeNull();
    expect(normalizeBrowserlessTokenCandidate('')).toBeNull();
    expect(normalizeBrowserlessTokenCandidate('   ')).toBeNull();
  });

  it('strips wrapping quotes and a token= prefix', () => {
    expect(normalizeBrowserlessTokenCandidate('"abc123"')).toBe('abc123');
    expect(normalizeBrowserlessTokenCandidate("'abc123'")).toBe('abc123');
    expect(normalizeBrowserlessTokenCandidate('token=abc123')).toBe('abc123');
    expect(normalizeBrowserlessTokenCandidate('?token=abc123')).toBe('abc123');
  });

  it('decodes URL-encoded tokens and keeps malformed ones intact', () => {
    expect(normalizeBrowserlessTokenCandidate('abc%20123')).toBe('abc 123');
    expect(normalizeBrowserlessTokenCandidate('abc%ZZ')).toBe('abc%ZZ');
  });
});

describe('describeBrowserlessError', () => {
  it('prefers an Error message', () => {
    expect(describeBrowserlessError(new Error('socket hang up'))).toBe('socket hang up');
  });

  it('reads a message from a plain object', () => {
    expect(describeBrowserlessError({ message: '  timed out  ' })).toBe('  timed out  ');
  });

  it('falls back to a nested Error', () => {
    expect(describeBrowserlessError({ error: new Error('nested failure') })).toBe('nested failure');
  });

  it('returns a generic message for unknown values', () => {
    expect(describeBrowserlessError(null)).toBe('Unknown Browserless connection error');
    expect(describeBrowserlessError('boom')).toBe('Unknown Browserless connection error');
    expect(describeBrowserlessError(new Error('   '))).toBe('Unknown Browserless connection error');
  });
});

describe('redactToken', () => {
  it('returns null for empty tokens', () => {
    expect(redactToken('')).toBeNull();
  });

  it('keeps two characters on each side for short tokens', () => {
    expect(redactToken('abcdefgh')).toBe('ab...gh');
  });

  it('keeps four characters on each side for long tokens', () => {
    expect(redactToken('abcdefghijkl')).toBe('abcd...ijkl');
  });
});

describe('resolveBrowserlessViewerPrewarmExpiry', () => {
  const now = new Date('2025-01-01T00:00:00.000Z').getTime();

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('falls back to the prewarm TTL when the cookie expiry is missing or invalid', () => {
    expect(resolveBrowserlessViewerPrewarmExpiry(null)).toBe(now + BROWSERLESS_PREWARM_TTL_MS);
    expect(resolveBrowserlessViewerPrewarmExpiry('not-a-date')).toBe(
      now + BROWSERLESS_PREWARM_TTL_MS,
    );
  });

  it('caps the expiry at the fallback window', () => {
    const farFuture = new Date(now + BROWSERLESS_PREWARM_TTL_MS * 3).toISOString();
    expect(resolveBrowserlessViewerPrewarmExpiry(farFuture)).toBe(now + BROWSERLESS_PREWARM_TTL_MS);
  });

  it('uses the cookie expiry when it is sooner but at least 30 seconds out', () => {
    const soon = new Date(now + 60_000).toISOString();
    expect(resolveBrowserlessViewerPrewarmExpiry(soon)).toBe(now + 60_000);

    const almostExpired = new Date(now + 5_000).toISOString();
    expect(resolveBrowserlessViewerPrewarmExpiry(almostExpired)).toBe(now + 30_000);
  });
});
