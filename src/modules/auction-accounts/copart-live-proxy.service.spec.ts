import type { Request as ExpressRequest, Response as ExpressResponse } from 'express';

import { CopartLiveProxyService } from './copart-live-proxy.service';

describe('CopartLiveProxyService', () => {
  let service: CopartLiveProxyService;
  const originalFetch = global.fetch;

  beforeEach(() => {
    service = new CopartLiveProxyService();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function createMockResponse() {
    const headers = new Map<string, string | string[]>();
    const res = {
      statusCode: 200,
      body: undefined as unknown,
      removeHeader: jest.fn((key: string) => {
        headers.delete(key.toLowerCase());
      }),
      setHeader: jest.fn((key: string, value: string | string[]) => {
        headers.set(key.toLowerCase(), value);
      }),
      status: jest.fn(function (this: any, code: number) {
        this.statusCode = code;
        return this;
      }),
      type: jest.fn(function (this: any) {
        return this;
      }),
      send: jest.fn(function (this: any, payload: unknown) {
        this.body = payload;
        return this;
      }),
      getHeaderValue: (key: string) => headers.get(key.toLowerCase()),
    };
    return res;
  }

  function createMockRequest(query: Record<string, string> = {}) {
    return {
      method: 'GET',
      query,
      header: jest.fn((name: string) => (name.toLowerCase() === 'host' ? 'bidnix.io' : undefined)),
    } as unknown as ExpressRequest;
  }

  it('rewrites upstream Copart 302 Location headers to stay inside the proxy', async () => {
    const sessionId = service.createSession({
      accountId: 'acc-1',
      targetUrl: 'https://www.copart.com/auctionDashboard',
      upstreamReferer: 'https://www.copart.com/auctionDashboard',
      cookieHeader: 'session=abc',
      cookieExpiresAt: null,
    });

    global.fetch = jest.fn().mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: {
          location: 'https://g2auction.copart.com/g2/auctions.html?siteLanguage=en&appId=g2',
          'set-cookie': 'g2token=xyz123; Domain=.copart.com; Path=/; HttpOnly; Secure',
        },
      }),
    ) as unknown as typeof fetch;

    const res = createMockResponse();
    await service.proxyHttp(
      sessionId,
      createMockRequest({ url: 'https://www.copart.com/auctionDashboard' }),
      res as unknown as ExpressResponse,
    );

    expect(res.statusCode).toBe(302);
    const rewrittenLocation = res.getHeaderValue('location');
    expect(typeof rewrittenLocation).toBe('string');
    expect(rewrittenLocation).toContain(`/api/auction-accounts/copart-live/proxy/${sessionId}?`);
    expect(rewrittenLocation).toContain(
      encodeURIComponent('https://g2auction.copart.com/g2/auctions.html?siteLanguage=en&appId=g2'),
    );

    // Subsequent proxied request should automatically carry the updated g2token cookie
    const secondFetch = jest.fn().mockResolvedValue(
      new Response('<html><head></head><body>OK</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
    );
    global.fetch = secondFetch as unknown as typeof fetch;

    const res2 = createMockResponse();
    await service.proxyHttp(
      sessionId,
      createMockRequest({
        url: 'https://g2auction.copart.com/g2/auctions.html?siteLanguage=en&appId=g2',
      }),
      res2 as unknown as ExpressResponse,
    );

    const fetchOptions = secondFetch.mock.calls[0]?.[1] as RequestInit;
    const sentHeaders = fetchOptions.headers as Headers;
    expect(sentHeaders.get('cookie')).toContain('session=abc');
    expect(sentHeaders.get('cookie')).toContain('g2token=xyz123');
    expect(String(res2.body)).toContain('window.__JXB_PROXY_REWRITE_URL__ = rewriteUrl');
  });
});
