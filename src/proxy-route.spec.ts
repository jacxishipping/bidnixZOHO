import { NextRequest } from 'next/server';

import { GET } from '../components/app/api/v1/proxy/route';

describe('Reverse proxy route', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue(
      new Response(
        '<html><head></head><body><link href="/dist/app.css" rel="stylesheet"><script src="/dist/app.js"></script><form action="/login"></form></body></html>',
        {
          status: 200,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'set-cookie': 'proxySession=abc123; Domain=.copart.com; Path=/; HttpOnly',
            'x-frame-options': 'DENY',
            'content-security-policy': "frame-ancestors 'none'",
          },
        },
      ),
    ) as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('rewrites upstream html assets and normalizes proxy cookies for localhost', async () => {
    const request = new NextRequest(
      'http://localhost:3000/api/v1/proxy?url=https%3A%2F%2Fexample.com%2Fauctions&session=foo%3Dbar',
      {
        headers: {
          host: 'localhost:3000',
          'sec-fetch-dest': 'document',
        },
      },
    );

    const response = await GET(request);
    const body = await response.text();
    const fetchCall = (global.fetch as jest.Mock).mock.calls[0] as [URL, RequestInit];
    const upstreamHeaders = fetchCall[1].headers as Headers;

    expect(fetchCall[0].toString()).toBe('https://example.com/auctions');
    expect(upstreamHeaders.get('Cookie')).toBe('foo=bar');
    expect(upstreamHeaders.get('Referer')).toBe('https://example.com/');
    expect(upstreamHeaders.get('Origin')).toBeNull();
    expect(response.headers.get('x-frame-options')).toBeNull();
    expect(response.headers.get('content-security-policy')).toBeNull();

    expect(body).toContain(
      '/api/v1/proxy?url=https%3A%2F%2Fexample.com%2Fdist%2Fapp.css&session=foo%3Dbar&upstreamReferer=https%3A%2F%2Fexample.com%2F',
    );
    expect(body).toContain(
      '/api/v1/proxy?url=https%3A%2F%2Fexample.com%2Fdist%2Fapp.js&session=foo%3Dbar&upstreamReferer=https%3A%2F%2Fexample.com%2F',
    );
    expect(body).toContain(
      '/api/v1/proxy?url=https%3A%2F%2Fexample.com%2Flogin&session=foo%3Dbar&upstreamReferer=https%3A%2F%2Fexample.com%2F',
    );
    expect(response.headers.get('set-cookie')).toContain('proxySession=abc123');
    expect(response.headers.get('set-cookie')).not.toContain('Domain=');
    expect(response.headers.get('set-cookie')).toContain('SameSite=None');
    expect(response.headers.get('set-cookie')).not.toContain('Secure');
  });
});
