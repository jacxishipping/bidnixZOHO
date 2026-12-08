import { resolveClientIp } from './client-ip';

describe('resolveClientIp', () => {
  it('prefers the Express-resolved request IP', () => {
    expect(resolveClientIp({ ip: '203.0.113.10', socket: { remoteAddress: '10.0.0.1' } })).toBe(
      '203.0.113.10',
    );
  });

  it('falls back to the socket address', () => {
    expect(resolveClientIp({ socket: { remoteAddress: '10.0.0.1' } })).toBe('10.0.0.1');
  });

  it('returns unknown when no address is available', () => {
    expect(resolveClientIp({})).toBe('unknown');
  });

  it('ignores spoofed X-Forwarded-For headers when trust proxy did not resolve an IP', () => {
    const request = {
      headers: { 'x-forwarded-for': '198.51.100.7' },
      socket: { remoteAddress: '10.0.0.1' },
    };

    expect(resolveClientIp(request)).toBe('10.0.0.1');
  });
});
