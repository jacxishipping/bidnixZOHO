import { randomUUID } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import * as httpProxy from 'http-proxy';

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const CHALLENGE_SCRIPT_PREFIX = '/vpwarding-';
const PROXY_SESSION_TTL_MS = 15 * 60 * 1000;
const PROXY_HTTP_PATH_PREFIX = '/api/auction-accounts/copart-live/proxy/';
const PROXY_WS_PATH_PREFIX = '/api/auction-accounts/copart-live/proxy-ws/';

type CopartLiveProxySession = {
  id: string;
  accountId: string;
  targetUrl: string;
  upstreamReferer: string | null;
  cookieHeader: string;
  expiresAtMs: number;
};

type CreateCopartLiveProxySessionInput = {
  accountId: string;
  targetUrl: string;
  upstreamReferer: string | null;
  cookieHeader: string;
  cookieExpiresAt: string | null;
};

function isCopartOrigin(target: URL) {
  const hostname = target.hostname.toLowerCase();
  return hostname === 'copart.com' || hostname === 'www.copart.com' || hostname.endsWith('.copart.com');
}

function isAllowedProxyOrigin(target: URL) {
  const hostname = target.hostname.toLowerCase();
  return isCopartOrigin(target) || hostname === 'cdn.cookielaw.org';
}

function isEscapedAssetPath(pathname: string) {
  return pathname.startsWith('/dist/') || pathname.startsWith('/css/') || pathname === '/serviceWorker.js';
}

function isSpecialPassthroughResponse(target: URL) {
  return (
    (target.hostname === 'cdn.cookielaw.org' && target.pathname.endsWith('/otSDKStub.js'))
    || target.pathname.startsWith(CHALLENGE_SCRIPT_PREFIX)
  );
}

function normalizeSessionExpiry(cookieExpiresAt: string | null) {
  const fallback = Date.now() + PROXY_SESSION_TTL_MS;

  if (!cookieExpiresAt) {
    return fallback;
  }

  const parsed = new Date(cookieExpiresAt).getTime();

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.max(Date.now() + 60_000, Math.min(parsed, fallback));
}

function mergeCookieHeaders(primary: string | null | undefined, secondary: string | null | undefined) {
  const cookieMap = new Map<string, string>();

  for (const source of [primary, secondary]) {
    if (!source) {
      continue;
    }

    source.split(';').forEach((chunk) => {
      const parts = chunk.split('=');
      const key = parts.shift()?.trim();

      if (!key) {
        return;
      }

      cookieMap.set(key, parts.join('='));
    });
  }

  return Array.from(cookieMap.entries()).map(([key, value]) => `${key}=${value}`).join('; ');
}

function rewriteEscapedAssetReference(value: string, sessionId: string, target: URL, upstreamReferer: string | null) {
  const normalizedValue = value.replace(/\\\//g, '/');

  if (!normalizedValue.startsWith('/')) {
    return value;
  }

  try {
    const rewrittenValue = buildProxyUrl(sessionId, new URL(normalizedValue, target), upstreamReferer);
    return value.includes('\\/') ? rewrittenValue.replace(/\//g, '\\/') : rewrittenValue;
  } catch {
    return value;
  }
}

function collectEscapedAssetReferences(body: string) {
  const normalizedBody = body.replace(/\\\//g, '/');
  const matches = normalizedBody.match(/\/(?:dist\/[^\s"'`<>)\\]+|css\/[^\s"'`<>)\\]+|serviceWorker\.js(?:\?[^\s"'`<>)\\]+)?)/g) || [];

  return Array.from(new Set(matches)).slice(0, 12);
}

function rewriteTextResponseBody(body: string, sessionId: string, target: URL, upstreamReferer: string | null) {
  const rewriteMatch = (rawValue: string) => rewriteEscapedAssetReference(rawValue, sessionId, target, upstreamReferer);

  let rewritten = body.replace(
    /url\(((?:\\\/|\/)(?:dist|css)(?:(?:\\\/|\/)[^\s"'`)\\]+)+|(?:\\\/|\/)serviceWorker\.js(?:[^\s"'`)\\]*)?)\)/gi,
    (match, value: string) => {
      const rewrittenValue = rewriteMatch(value);
      return rewrittenValue === value ? match : `url(${rewrittenValue})`;
    },
  );

  rewritten = rewritten.replace(
    /(["'`])((?:\\\/|\/)(?:dist|css)(?:(?:\\\/|\/)[^\s"'`<>)\\]+)+|(?:\\\/|\/)serviceWorker\.js(?:[^\s"'`<>)\\]*)?)\1/g,
    (match, quote: string, value: string) => {
      const rewrittenValue = rewriteMatch(value);
      return rewrittenValue === value ? match : `${quote}${rewrittenValue}${quote}`;
    },
  );

  return rewritten;
}

function isResponseTextRewritable(contentType: string) {
  return [
    'text/css',
    'text/plain',
  ].some((type) => contentType.includes(type));
}

function buildProxyUrl(sessionId: string, target: URL, upstreamReferer: string | null = null) {
  const params = new URLSearchParams({ url: target.toString() });

  if (upstreamReferer) {
    params.set('upstreamReferer', upstreamReferer);
  }

  return `${PROXY_HTTP_PATH_PREFIX}${sessionId}?${params.toString()}`;
}

function buildProxyWebSocketUrlExpression(sessionId: string, targetExpression: string, upstreamRefererValue: string) {
  return `
        (function() {
          var wsProxyUrl = new URL(${JSON.stringify(`${PROXY_WS_PATH_PREFIX}${sessionId}`)}, window.location.origin);
          wsProxyUrl.protocol = wsProxyUrl.protocol === 'https:' ? 'wss:' : 'ws:';
          wsProxyUrl.searchParams.set('url', ${targetExpression});
          if (${upstreamRefererValue}) {
            wsProxyUrl.searchParams.set('upstreamReferer', ${upstreamRefererValue});
          }
          return wsProxyUrl.toString();
        })()
  `;
}

function rewriteHtmlDocument(html: string, sessionId: string, target: URL, upstreamReferer: string | null) {
  const rewriteAttribute = (attribute: 'src' | 'href' | 'action') => {
    const pattern = new RegExp(`(${attribute}=["'])([^"']+)(["'])`, 'gi');

    return (input: string) =>
      input.replace(pattern, (match, prefix: string, value: string, suffix: string) => {
        if (
          !value
          || value.startsWith('#')
          || value.startsWith('data:')
          || value.startsWith('javascript:')
          || value.startsWith('mailto:')
          || value.startsWith('tel:')
        ) {
          return match;
        }

        try {
          const resolved = new URL(value, target);
          return `${prefix}${buildProxyUrl(sessionId, resolved, upstreamReferer)}${suffix}`;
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
        var fallbackTargetUrl = ${JSON.stringify(target.toString())};
        var upstreamRefererValue = ${JSON.stringify(upstreamReferer ?? '')};
        var baseProxyUrl = ${JSON.stringify(`${PROXY_HTTP_PATH_PREFIX}${sessionId}`)};

        function buildProxyAssetUrl(url) {
          var proxyUrl = new URL(baseProxyUrl, window.location.origin);
          proxyUrl.searchParams.set('url', url);
          if (upstreamRefererValue) {
            proxyUrl.searchParams.set('upstreamReferer', upstreamRefererValue);
          }
          return proxyUrl.pathname + '?' + proxyUrl.searchParams.toString();
        }

        function resolveUrl(url) {
          if (!url || typeof url !== 'string') return url;
          if (
            url.startsWith('blob:') ||
            url.startsWith('data:') ||
            url.startsWith('javascript:') ||
            url.startsWith('mailto:') ||
            url.startsWith('tel:') ||
            url.startsWith('about:')
          ) {
            return url;
          }
          if (url.startsWith('${PROXY_HTTP_PATH_PREFIX}${sessionId}') || url.startsWith('${PROXY_WS_PATH_PREFIX}${sessionId}')) {
            return url;
          }
          try {
            return new URL(url, fallbackTargetUrl).toString();
          } catch (e) {
            return url;
          }
        }

        function rewriteUrl(url) {
          if (!url || typeof url !== 'string') return url;
          var resolvedUrl = resolveUrl(url);
          if (
            !resolvedUrl ||
            resolvedUrl.startsWith('blob:') ||
            resolvedUrl.startsWith('data:') ||
            resolvedUrl.startsWith('javascript:') ||
            resolvedUrl.startsWith('mailto:') ||
            resolvedUrl.startsWith('tel:') ||
            resolvedUrl.startsWith('about:') ||
            resolvedUrl.startsWith('ws:') ||
            resolvedUrl.startsWith('wss:') ||
            resolvedUrl.startsWith('${PROXY_HTTP_PATH_PREFIX}${sessionId}')
          ) {
            return resolvedUrl;
          }
          if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://')) {
            return buildProxyAssetUrl(resolvedUrl);
          }
          return resolvedUrl;
        }

        function rewriteSocketUrl(url) {
          if (!url) return url;
          var rawValue = typeof url === 'string' ? url : String(url);
          var resolvedUrl = resolveUrl(rawValue);
          if (!resolvedUrl) {
            return resolvedUrl;
          }
          if (resolvedUrl.startsWith('ws://') || resolvedUrl.startsWith('wss://')) {
            return ${buildProxyWebSocketUrlExpression(sessionId, 'resolvedUrl', 'upstreamRefererValue')};
          }
          return resolvedUrl;
        }

        function rewriteCssUrls(input) {
          if (!input || typeof input !== 'string') {
            return input;
          }

          return input.replace(/url[(]([^)]*)[)]/gi, function(match, rawValue) {
            var value = rawValue.trim().replace(/^['"]|['"]$/g, '');
            var rewrittenValue = rewriteUrl(value);
            if (!rewrittenValue || rewrittenValue === value) {
              return match;
            }

            var wrappedQuote = rawValue.trim().charAt(0) === '\'' || rawValue.trim().charAt(0) === '"'
              ? rawValue.trim().charAt(0)
              : '';
            return 'url(' + wrappedQuote + rewrittenValue + wrappedQuote + ')';
          });
        }

        var originalSetAttribute = Element.prototype.setAttribute;

        function rewriteElementAttributes(element) {
          if (!element || element.nodeType !== Node.ELEMENT_NODE) {
            return;
          }

          ['src', 'href', 'action'].forEach(function(attribute) {
            var currentValue = element.getAttribute(attribute);
            if (!currentValue) {
              return;
            }

            var rewrittenValue = rewriteUrl(currentValue);
            if (rewrittenValue && rewrittenValue !== currentValue) {
              originalSetAttribute.call(element, attribute, rewrittenValue);
            }
          });

          if (element.hasAttribute('srcset')) {
            var srcsetValue = element.getAttribute('srcset');
            if (srcsetValue) {
              var rewrittenSrcset = srcsetValue
                .split(',')
                .map(function(candidate) {
                  var trimmed = candidate.trim();
                  if (!trimmed) return trimmed;
                  var parts = trimmed.split(' ').filter(Boolean);
                  parts[0] = rewriteUrl(parts[0]) || parts[0];
                  return parts.join(' ');
                })
                .join(', ');
              if (rewrittenSrcset !== srcsetValue) {
                originalSetAttribute.call(element, 'srcset', rewrittenSrcset);
              }
            }
          }

          if (element.hasAttribute('style')) {
            var styleValue = element.getAttribute('style');
            if (styleValue) {
              var rewrittenStyle = rewriteCssUrls(styleValue);
              if (rewrittenStyle !== styleValue) {
                originalSetAttribute.call(element, 'style', rewrittenStyle);
              }
            }
          }
        }

        function rewriteTree(root) {
          if (!root) {
            return;
          }

          rewriteElementAttributes(root);

          if (root.querySelectorAll) {
            root.querySelectorAll('[src], [href], [action], [srcset], [style]').forEach(rewriteElementAttributes);
          }
        }

        Element.prototype.setAttribute = function(name, value) {
          if (typeof name === 'string' && typeof value === 'string') {
            var lowerName = name.toLowerCase();
            if (lowerName === 'src' || lowerName === 'href' || lowerName === 'action') {
              value = rewriteUrl(value) || value;
            } else if (lowerName === 'style') {
              value = rewriteCssUrls(value) || value;
            }
          }

          return originalSetAttribute.call(this, name, value);
        };

        function patchUrlProperty(ctor, property) {
          if (!ctor || !ctor.prototype) {
            return;
          }

          var descriptor = Object.getOwnPropertyDescriptor(ctor.prototype, property);
          if (!descriptor || !descriptor.set || !descriptor.get) {
            return;
          }

          Object.defineProperty(ctor.prototype, property, {
            configurable: descriptor.configurable,
            enumerable: descriptor.enumerable,
            get: descriptor.get,
            set: function(value) {
              if (typeof value === 'string') {
                value = rewriteUrl(value) || value;
              }
              return descriptor.set.call(this, value);
            },
          });
        }

        patchUrlProperty(HTMLAnchorElement, 'href');
        patchUrlProperty(HTMLFormElement, 'action');
        patchUrlProperty(HTMLIFrameElement, 'src');
        patchUrlProperty(HTMLImageElement, 'src');
        patchUrlProperty(HTMLLinkElement, 'href');
        patchUrlProperty(HTMLScriptElement, 'src');
        patchUrlProperty(HTMLSourceElement, 'src');
        patchUrlProperty(HTMLTrackElement, 'src');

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

        var OriginalWebSocket = window.WebSocket;
        if (OriginalWebSocket) {
          var ProxyWebSocket = function(url, protocols) {
            var proxiedUrl = rewriteSocketUrl(typeof url === 'string' ? url : String(url));
            return protocols === undefined
              ? new OriginalWebSocket(proxiedUrl)
              : new OriginalWebSocket(proxiedUrl, protocols);
          };
          ProxyWebSocket.prototype = OriginalWebSocket.prototype;
          Object.defineProperty(ProxyWebSocket, 'CONNECTING', { value: OriginalWebSocket.CONNECTING });
          Object.defineProperty(ProxyWebSocket, 'OPEN', { value: OriginalWebSocket.OPEN });
          Object.defineProperty(ProxyWebSocket, 'CLOSING', { value: OriginalWebSocket.CLOSING });
          Object.defineProperty(ProxyWebSocket, 'CLOSED', { value: OriginalWebSocket.CLOSED });
          window.WebSocket = ProxyWebSocket;
        }

        var OriginalEventSource = window.EventSource;
        if (OriginalEventSource) {
          window.EventSource = function(url, config) {
            return new OriginalEventSource(rewriteUrl(typeof url === 'string' ? url : String(url)), config);
          };
          window.EventSource.prototype = OriginalEventSource.prototype;
        }

        var originalWindowOpen = window.open;
        window.open = function(url, targetName, features) {
          return originalWindowOpen.call(window, rewriteUrl(url) || url, targetName, features);
        };

        var observer = new MutationObserver(function(mutations) {
          mutations.forEach(function(mutation) {
            if (mutation.type === 'attributes' && mutation.target) {
              rewriteElementAttributes(mutation.target);
            }

            mutation.addedNodes.forEach(function(node) {
              rewriteTree(node);
            });
          });
        });

        observer.observe(document.documentElement, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['src', 'href', 'action', 'srcset', 'style'],
        });

        rewriteTree(document.documentElement);
      })();
    </script>`,
  );
}

@Injectable()
export class CopartLiveProxyService {
  private readonly logger = new Logger(CopartLiveProxyService.name);
  private readonly sessions = new Map<string, CopartLiveProxySession>();
  private readonly wsProxy = httpProxy.createProxyServer({
    changeOrigin: true,
    ws: true,
    secure: true,
    xfwd: true,
    ignorePath: true,
  });

  constructor() {
    this.wsProxy.on('error', (error, _req, socket) => {
      this.logger.warn(`Copart live websocket proxy failed: ${error instanceof Error ? error.message : error}`);

      if (socket && 'writable' in socket && socket.writable) {
        try {
          socket.end();
        } catch {
          // ignore close failures
        }
      }
    });
  }

  createSession(input: CreateCopartLiveProxySessionInput) {
    this.cleanupExpiredSessions();

    const id = randomUUID();
    this.sessions.set(id, {
      id,
      accountId: input.accountId,
      targetUrl: input.targetUrl,
      upstreamReferer: input.upstreamReferer,
      cookieHeader: input.cookieHeader,
      expiresAtMs: normalizeSessionExpiry(input.cookieExpiresAt),
    });

    return id;
  }

  hasActiveSession(sessionId: string) {
    return this.getSession(sessionId) != null;
  }

  async disposeSession(sessionId: string) {
    this.sessions.delete(sessionId);
  }

  async proxyHttp(sessionId: string, req: ExpressRequest, res: ExpressResponse) {
    const session = this.getSession(sessionId);

    if (!session) {
      res.status(410).send('Copart live proxy session expired. Refresh the auction session and try again.');
      return;
    }

    const target = this.resolveHttpTarget(req.query.url, session.targetUrl);
    const targetUrl = new URL(target);
    const upstreamReferer = this.resolveUpstreamReferer(req.query.upstreamReferer, session.upstreamReferer, targetUrl);
    const response = await fetch(target, this.buildFetchOptions(req, target, upstreamReferer, session.cookieHeader));
    const contentType = response.headers.get('content-type') || '';

    res.removeHeader('X-Frame-Options');
    res.removeHeader('Content-Security-Policy');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Cache-Control', 'no-store');
    res.status(response.status);

    this.copyResponseHeaders(req, res, response);

    if (isSpecialPassthroughResponse(targetUrl)) {
      const body = Buffer.from(await response.arrayBuffer());
      res.send(body);
      return;
    }

    if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
      const html = await response.text();
      res.type('text/html; charset=utf-8').send(rewriteHtmlDocument(html, sessionId, new URL(target), upstreamReferer));
      return;
    }

    if (isResponseTextRewritable(contentType)) {
      const body = await response.text();
      const emittedEscapes = collectEscapedAssetReferences(body);
      if (emittedEscapes.length > 0) {
        this.logger.log(`Copart live proxy rewrote ${emittedEscapes.length} escaped asset references for ${targetUrl.toString()}`);
      }

      res.send(rewriteTextResponseBody(body, sessionId, targetUrl, upstreamReferer));
      return;
    }

    res.send(Buffer.from(await response.arrayBuffer()));
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const requestUrl = this.parseIncomingUrl(req);

    if (!requestUrl || !requestUrl.pathname.startsWith(PROXY_WS_PATH_PREFIX)) {
      return false;
    }

    const sessionId = requestUrl.pathname.slice(PROXY_WS_PATH_PREFIX.length).split('/')[0];
    const session = this.getSession(sessionId);

    if (!session) {
      socket.write('HTTP/1.1 410 Gone\r\n\r\n');
      socket.destroy();
      return true;
    }

    let target: URL;

    try {
      target = this.resolveSocketTarget(requestUrl.searchParams.get('url'), session.targetUrl);
    } catch {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return true;
    }

    const upstreamReferer = this.resolveUpstreamReferer(requestUrl.searchParams.get('upstreamReferer'), session.upstreamReferer, target);
    const mergedCookies = mergeCookieHeaders(session.cookieHeader, req.headers.cookie);

    req.url = `${target.pathname}${target.search}`;
    req.headers.host = target.host;
    req.headers.origin = target.origin;
    req.headers.referer = upstreamReferer;
    if (mergedCookies) {
      req.headers.cookie = mergedCookies;
    }

    this.wsProxy.ws(req, socket, head, {
      target: target.origin,
      headers: {
        Cookie: mergedCookies,
        Origin: target.origin,
        Referer: upstreamReferer,
      },
    });

    return true;
  }

  private getSession(sessionId: string) {
    this.cleanupExpiredSessions();

    const session = this.sessions.get(sessionId);

    if (!session) {
      return null;
    }

    if (session.expiresAtMs <= Date.now()) {
      this.sessions.delete(sessionId);
      return null;
    }

    return session;
  }

  private cleanupExpiredSessions() {
    const now = Date.now();

    for (const [sessionId, session] of this.sessions.entries()) {
      if (session.expiresAtMs <= now) {
        this.sessions.delete(sessionId);
      }
    }
  }

  private parseIncomingUrl(req: IncomingMessage) {
    const host = req.headers.host ?? 'localhost';
    const requestUrl = req.url;

    if (!requestUrl) {
      return null;
    }

    try {
      return new URL(requestUrl, `http://${host}`);
    } catch {
      return null;
    }
  }

  private resolveHttpTarget(rawTarget: unknown, fallbackTarget: string) {
    const candidate = typeof rawTarget === 'string' && rawTarget.trim().length > 0 ? rawTarget.trim() : fallbackTarget;
    const target = new URL(candidate);

    if (target.protocol !== 'https:' || !isAllowedProxyOrigin(target)) {
      throw new Error('Only approved https upstream URLs can be proxied');
    }

    return target.toString();
  }

  private resolveSocketTarget(rawTarget: string | null, fallbackTarget: string) {
    const candidate = rawTarget?.trim() || fallbackTarget;
    const target = new URL(candidate);

    if ((target.protocol !== 'wss:' && target.protocol !== 'ws:') || !isCopartOrigin(target)) {
      throw new Error('Only Copart websocket URLs can be proxied');
    }

    return target;
  }

  private resolveUpstreamReferer(rawReferer: unknown, sessionReferer: string | null, target: URL) {
    if (typeof rawReferer === 'string' && rawReferer.trim().length > 0) {
      try {
        return new URL(rawReferer).toString();
      } catch {
        // fall through
      }
    }

    if (sessionReferer) {
      return sessionReferer;
    }

    return `${target.origin}/`;
  }

  private buildFetchOptions(req: ExpressRequest, targetUrl: string, upstreamReferer: string, cookieHeader: string): RequestInit {
    const headers = new Headers();
    headers.set('User-Agent', req.header('user-agent') || BROWSER_USER_AGENT);
    headers.set('Accept', this.resolveAcceptHeader(req, new URL(targetUrl)));
    headers.set('Accept-Language', 'en-US,en;q=0.9');
    headers.set('Referer', upstreamReferer);

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      headers.set('Origin', new URL(upstreamReferer).origin);
    }

    const incomingContentType = req.header('content-type');
    if (incomingContentType) {
      headers.set('Content-Type', incomingContentType);
    }

    const combinedCookies = mergeCookieHeaders(cookieHeader, req.header('cookie'));
    if (combinedCookies) {
      headers.set('Cookie', combinedCookies);
    }

    const body = this.buildRequestBody(req);

    return {
      method: req.method,
      headers,
      ...(body !== undefined ? { body: body as BodyInit } : {}),
    };
  }

  private buildRequestBody(req: ExpressRequest) {
    if (req.method === 'GET' || req.method === 'HEAD') {
      return undefined;
    }

    if (Buffer.isBuffer(req.body) || typeof req.body === 'string') {
      return req.body;
    }

    const contentType = (req.header('content-type') || '').toLowerCase();

    if (contentType.includes('application/json') && req.body != null) {
      return JSON.stringify(req.body);
    }

    if (contentType.includes('application/x-www-form-urlencoded') && req.body && typeof req.body === 'object') {
      return new URLSearchParams(req.body as Record<string, string>).toString();
    }

    return undefined;
  }

  private resolveAcceptHeader(req: ExpressRequest, target: URL) {
    const destination = req.header('sec-fetch-dest');

    if (isSpecialPassthroughResponse(target) || destination === 'script') {
      return '*/*';
    }

    if (destination === 'style') {
      return 'text/css,*/*;q=0.1';
    }

    if (destination === 'image') {
      return 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8';
    }

    return 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/json,text/plain';
  }

  private copyResponseHeaders(req: ExpressRequest, res: ExpressResponse, response: globalThis.Response) {
    const rewrittenCookies = this.rewriteSetCookieHeaders(req, response);

    response.headers.forEach((value, key) => {
      const normalizedKey = key.toLowerCase();

      if (
        normalizedKey === 'set-cookie'
        || normalizedKey === 'x-frame-options'
        || normalizedKey === 'content-security-policy'
        || normalizedKey === 'content-encoding'
        || normalizedKey === 'content-length'
        || normalizedKey === 'transfer-encoding'
      ) {
        return;
      }

      res.setHeader(key, value);
    });

    if (rewrittenCookies.length > 0) {
      res.setHeader('Set-Cookie', rewrittenCookies);
    }
  }

  private rewriteSetCookieHeaders(req: ExpressRequest, response: globalThis.Response) {
    const responseHeaders = response.headers as Headers & { getSetCookie?: () => string[] };
    const setCookieHeaders = responseHeaders.getSetCookie
      ? responseHeaders.getSetCookie()
      : response.headers.get('set-cookie')?.split(/,(?=\s*[a-zA-Z0-9_-]+\=)/) || [];

    const isLocalhost = (req.header('host') || '').includes('localhost');

    return setCookieHeaders.map((cookie) => {
      let nextCookie = cookie.replace(/Domain=[^;]+;?\s*/gi, '');
      nextCookie = nextCookie.replace(/SameSite=[^;]+;?\s*/gi, '');

      if (isLocalhost) {
        nextCookie = nextCookie.replace(/Secure;?\s*/gi, '');
      }

      return `${nextCookie.replace(/(;$)/, '')}; SameSite=None${!isLocalhost ? '; Secure' : ''}`;
    });
  }
}