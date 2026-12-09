import type { INestApplication } from '@nestjs/common';

import { applySecurity } from './security.middleware';

interface FakeResponse {
  headers: Record<string, string | string[]>;
  setHeader: jest.Mock;
  getHeader: jest.Mock;
  removeHeader: jest.Mock;
}

function createResponse(): FakeResponse {
  const headers: Record<string, string | string[]> = {};
  const res: FakeResponse = {
    headers,
    setHeader: jest.fn((name: string, value: string | string[]) => {
      headers[name.toLowerCase()] = value;
    }),
    getHeader: jest.fn((name: string) => headers[name.toLowerCase()]),
    removeHeader: jest.fn((name: string) => {
      delete headers[name.toLowerCase()];
    }),
  };
  return res;
}

function applyAndGetMiddleware(mode: 'api' | 'viewer-proxy') {
  const app = { use: jest.fn() } as unknown as INestApplication;
  applySecurity(app, { mode });
  const use = (app.use as unknown as jest.Mock).mock.calls;
  expect(use).toHaveLength(1);
  return use[0][0] as (req: Record<string, unknown>, res: FakeResponse, next: () => void) => void;
}

describe('applySecurity', () => {
  it('installs one middleware', () => {
    const app = { use: jest.fn() } as unknown as INestApplication;

    applySecurity(app, { mode: 'api' });

    expect(app.use).toHaveBeenCalledTimes(1);
  });

  it('keeps strict CSP and HSTS for the API', () => {
    const middleware = applyAndGetMiddleware('api');
    const res = createResponse();
    const next = jest.fn();

    middleware({}, res, next);

    expect(next).toHaveBeenCalled();
    const csp = String(res.headers['content-security-policy']);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(String(res.headers['strict-transport-security'])).toContain('max-age=31536000');
    expect(String(res.headers['strict-transport-security'])).toContain('includeSubDomains');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cross-origin-embedder-policy']).toBeUndefined();
  });

  it('relaxes CSP, COEP, CORP and framing for the viewer proxy', () => {
    const middleware = applyAndGetMiddleware('viewer-proxy');
    const res = createResponse();
    const next = jest.fn();

    middleware({}, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.headers['content-security-policy']).toBeUndefined();
    expect(res.headers['cross-origin-embedder-policy']).toBeUndefined();
    expect(res.headers['cross-origin-resource-policy']).toBeUndefined();
    expect(res.headers['x-frame-options']).toBeUndefined();
  });
});
