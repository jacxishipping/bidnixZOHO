import { describeBrowserlessError, normalizeBrowserlessTokenCandidate } from './copart-browserless';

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
