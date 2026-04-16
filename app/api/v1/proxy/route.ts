import { NextRequest, NextResponse } from 'next/server';

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function buildProxyUrl(target: URL, sessionCookies: string | null) {
  const params = new URLSearchParams({ url: target.toString() });

  if (sessionCookies) {
    params.set('session', sessionCookies);
  }

  return `/api/v1/proxy?${params.toString()}`;
}

function rewriteHtmlDocument(html: string, target: URL, sessionCookies: string | null) {
  const rewriteAttribute = (attribute: 'src' | 'href' | 'action') => {
    const pattern = new RegExp(`(${attribute}=["'])([^"']+)(["'])`, 'gi');

    return (input: string) =>
      input.replace(pattern, (match, prefix: string, value: string, suffix: string) => {
        if (
          !value ||
          value.startsWith('#') ||
          value.startsWith('data:') ||
          value.startsWith('javascript:') ||
          value.startsWith('mailto:') ||
          value.startsWith('tel:')
        ) {
          return match;
        }

        try {
          const resolved = new URL(value, target);
          return `${prefix}${buildProxyUrl(resolved, sessionCookies)}${suffix}`;
        } catch {
          return match;
        }
      });
  };

  let rewritten = html;

  rewritten = rewriteAttribute('src')(rewritten);
  rewritten = rewriteAttribute('href')(rewritten);
  rewritten = rewriteAttribute('action')(rewritten);

  return rewritten.replace(
    /<head([^>]*)>/i,
    `<head$1><meta name="referrer" content="no-referrer" />`,
  );
}

export async function GET(req: NextRequest) {
  const urlParams = new URL(req.url).searchParams;
  const targetUrl = urlParams.get('url');
  const sessionCookies = urlParams.get('session');

  if (!targetUrl) {
    return new NextResponse('Missing url parameter', { status: 400 });
  }

  try {
    const resolvedTargetUrl = new URL(targetUrl);
    const headers = new Headers();
    // Impersonate a standard browser
    headers.set('User-Agent', req.headers.get('User-Agent') || BROWSER_USER_AGENT);
    headers.set('Accept', 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8');
    headers.set('Accept-Language', 'en-US,en;q=0.9');
    headers.set('Referer', resolvedTargetUrl.origin);
    headers.set('Origin', resolvedTargetUrl.origin);
    
    // Inject the Puppeteer cookies so Copart thinks we are logged in!
    if (sessionCookies) {
      headers.set('Cookie', sessionCookies);
    }

    const response = await fetch(resolvedTargetUrl, {
      method: 'GET',
      headers,
    });

    const newHeaders = new Headers(response.headers);
    // Strip security headers that block iframing
    newHeaders.delete('x-frame-options');
    newHeaders.delete('content-security-policy');
    
    const contentType = response.headers.get('content-type') || '';

    if (contentType.includes('text/html')) {
      const html = await response.text();
      const rewrittenHtml = rewriteHtmlDocument(html, resolvedTargetUrl, sessionCookies);
      newHeaders.set('content-type', 'text/html; charset=utf-8');

      return new NextResponse(rewrittenHtml, {
        status: response.status,
        statusText: response.statusText,
        headers: newHeaders,
      });
    }

    // Stream non-HTML responses back untouched.
    return new NextResponse(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: newHeaders,
    });
  } catch (error) {
    return new NextResponse('Proxy error: ' + (error as Error).message, { status: 500 });
  }
}
