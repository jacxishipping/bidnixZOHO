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
    `<head$1><meta name="referrer" content="no-referrer" />
    <script>
      (function() {
        var params = new URLSearchParams(window.location.search);
        var baseProxyUrl = "/api/v1/proxy?session=" + encodeURIComponent(params.get('session') || "") + "&url=";
        var targetOrigin = "${target.origin}";
        var currentUrlAttr = params.get('url');
        if (currentUrlAttr) {
          try { targetOrigin = new URL(currentUrlAttr).origin; } catch(e){}
        }

        function rewriteUrl(url) {
          if (!url) return url;
          if (typeof url !== 'string') return url;
          if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('ws:') || url.startsWith('wss:')) return url;
          if (url.startsWith('http://') || url.startsWith('https://')) {
            if (url.includes('/api/v1/proxy')) return url;
            return baseProxyUrl + encodeURIComponent(url);
          }
          if (url.startsWith('/')) {
            return baseProxyUrl + encodeURIComponent(targetOrigin + url);
          }
          let base = currentUrlAttr ? currentUrlAttr.split('?')[0] : targetOrigin;
          if (!base.endsWith('/')) base += '/';
          return baseProxyUrl + encodeURIComponent(base + url);
        }

        var originalFetch = window.fetch;
        window.fetch = function() {
          var args = Array.prototype.slice.call(arguments);
          if (args[0]) {
            if (typeof args[0] === 'string') {
              args[0] = rewriteUrl(args[0]);
            } else if (args[0] instanceof Request) {
              args[0] = new Request(rewriteUrl(args[0].url), args[0]);
            }
          }
          return originalFetch.apply(this, args);
        };

        var originalXhrOpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function() {
          var args = Array.prototype.slice.call(arguments);
          if (args[1] && typeof args[1] === 'string') {
            args[1] = rewriteUrl(args[1]);
          }
          return originalXhrOpen.apply(this, args);
        };
      })();
    </script>`
  );
}

async function proxyHandler(req: NextRequest) {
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
    headers.set('Accept', 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/json,text/plain');
    headers.set('Accept-Language', 'en-US,en;q=0.9');
    
    // Only set origin if method is POST/PUT/PATCH/OPTIONS to avoid strict GET check failures
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      headers.set('Origin', resolvedTargetUrl.origin);
    }
    headers.set('Referer', resolvedTargetUrl.toString());
    
    // Carry over specific incoming headers
    const incomingContentType = req.headers.get('content-type');
    if (incomingContentType) {
      headers.set('Content-Type', incomingContentType);
    }

    if (sessionCookies) {
      headers.set('Cookie', sessionCookies);
    }

    const fetchOptions: RequestInit = {
      method: req.method,
      headers,
    };

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      fetchOptions.body = await req.blob();
    }

    const response = await fetch(resolvedTargetUrl, fetchOptions);

    const newHeaders = new Headers(response.headers);
    // Strip security headers that block iframing
    newHeaders.delete('x-frame-options');
    newHeaders.delete('content-security-policy');
    
    const contentType = response.headers.get('content-type') || '';

    if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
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

export const GET = proxyHandler;
export const POST = proxyHandler;
export const PUT = proxyHandler;
export const PATCH = proxyHandler;
export const DELETE = proxyHandler;
export const OPTIONS = proxyHandler;
