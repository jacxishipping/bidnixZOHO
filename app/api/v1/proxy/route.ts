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

    const incomingCookies = req.headers.get('cookie');
    
    // Combine the session from the URL + any cookies the browser saved from previous proxy responses (like CAPTCHA cookies)
    // We must merge them carefully so the browser's fresh cookies OVERRIDE the old cached session cookies!
    const cookieMap = new Map<string, string>();
    
    if (sessionCookies) {
      sessionCookies.split(';').forEach(c => {
        const parts = c.split('=');
        const key = parts.shift()?.trim();
        if (key) cookieMap.set(key, parts.join('='));
      });
    }

    if (incomingCookies) {
      incomingCookies.split(';').forEach(c => {
        const parts = c.split('=');
        const key = parts.shift()?.trim();
        if (key) cookieMap.set(key, parts.join('='));
      });
    }

    const combinedCookies = Array.from(cookieMap.entries()).map(([k, v]) => `${k}=${v}`).join('; ');

    if (combinedCookies) {
      headers.set('Cookie', combinedCookies);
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
    
    // We modify the body, so we must strip encoding and length headers
    newHeaders.delete('content-encoding');
    newHeaders.delete('content-length');

    // Rewrite Set-Cookie domains so they are stored by the proxy's domain (localhost/github.dev)
    const responseHeaders = response.headers as Headers & { getSetCookie?: () => string[] };
    const setCookieHeaders = responseHeaders.getSetCookie
      ? responseHeaders.getSetCookie()
      : response.headers.get('set-cookie')?.split(/,(?=\s*[a-zA-Z0-9_-]+\=)/) || [];

    if (setCookieHeaders && setCookieHeaders.length > 0) {
      newHeaders.delete('set-cookie');
      for (let cookie of setCookieHeaders) {
        // Strip the Domain attribute completely to default to the proxy's current host
        cookie = cookie.replace(/Domain=[^;]+;?\s*/gi, '');
        // Default SameSite to None for iframe embedding and enable Secure over proxy tunnel
        cookie = cookie.replace(/SameSite=[^;]+;?\s*/gi, '');
        
        const isLocalhost = req.headers.get('host')?.includes('localhost');
        if (isLocalhost) {
          cookie = cookie.replace(/Secure;?\s*/gi, '');
        }

        cookie = `${cookie.replace(/(;$)/, '')}; SameSite=None${!isLocalhost ? '; Secure' : ''}`;
        
        newHeaders.append('set-cookie', cookie);
      }
    }
    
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
