import { NextRequest, NextResponse } from 'next/server';

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const CHALLENGE_SCRIPT_PREFIX = '/vpwarding-';

function isEscapedAssetPath(pathname: string) {
  return (
    pathname.startsWith('/dist/') ||
    pathname.startsWith('/css/') ||
    pathname === '/serviceWorker.js'
  );
}

function isSpecialPassthroughResponse(target: URL) {
  return (
    (target.hostname === 'cdn.cookielaw.org' && target.pathname.endsWith('/otSDKStub.js')) ||
    target.pathname.startsWith(CHALLENGE_SCRIPT_PREFIX)
  );
}

function rewriteEscapedAssetReference(
  value: string,
  target: URL,
  sessionCookies: string | null,
  upstreamReferer: string | null,
) {
  const normalizedValue = value.replace(/\\\//g, '/');

  if (!normalizedValue.startsWith('/')) {
    return value;
  }

  try {
    const rewrittenValue = buildProxyUrl(
      new URL(normalizedValue, target),
      sessionCookies,
      upstreamReferer,
    );
    return value.includes('\\/') ? rewrittenValue.replace(/\//g, '\\/') : rewrittenValue;
  } catch {
    return value;
  }
}

function collectEscapedAssetReferences(body: string) {
  const normalizedBody = body.replace(/\\\//g, '/');
  const matches =
    normalizedBody.match(
      /\/(?:dist\/[^\s"'`<>)\\]+|css\/[^\s"'`<>)\\]+|serviceWorker\.js(?:\?[^\s"'`<>)\\]+)?)/g,
    ) || [];

  return Array.from(new Set(matches)).slice(0, 12);
}

function rewriteTextResponseBody(
  body: string,
  target: URL,
  sessionCookies: string | null,
  upstreamReferer: string | null,
) {
  const rewriteMatch = (rawValue: string) =>
    rewriteEscapedAssetReference(rawValue, target, sessionCookies, upstreamReferer);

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
    'text/javascript',
    'application/javascript',
    'application/x-javascript',
    'text/ecmascript',
    'application/ecmascript',
    'text/plain',
  ].some((type) => contentType.includes(type));
}

function logProxyEscape(
  message: string,
  details: Record<string, string | number | null | string[]>,
) {
  console.info(`[proxy] ${message}`, JSON.stringify(details));
}

function resolveUpstreamReferer(req: NextRequest, target: URL) {
  const explicitUpstreamReferer = new URL(req.url).searchParams.get('upstreamReferer');

  if (explicitUpstreamReferer) {
    try {
      return new URL(explicitUpstreamReferer).toString();
    } catch {
      return `${target.origin}/`;
    }
  }

  const incomingReferer = req.headers.get('referer');

  if (!incomingReferer) {
    return `${target.origin}/`;
  }

  try {
    const refererUrl = new URL(incomingReferer);

    if (refererUrl.pathname === '/api/v1/proxy') {
      const upstreamReferer = refererUrl.searchParams.get('url');
      if (upstreamReferer) {
        return new URL(upstreamReferer).toString();
      }
    }

    return refererUrl.toString();
  } catch {
    return `${target.origin}/`;
  }
}

function resolveAcceptHeader(req: NextRequest, target: URL) {
  const destination = req.headers.get('sec-fetch-dest');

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

function buildProxyUrl(
  target: URL,
  sessionCookies: string | null,
  upstreamReferer: string | null = null,
) {
  const params = new URLSearchParams({ url: target.toString() });

  if (sessionCookies) {
    params.set('session', sessionCookies);
  }

  if (upstreamReferer) {
    params.set('upstreamReferer', upstreamReferer);
  }

  return `/api/v1/proxy?${params.toString()}`;
}

function repairMalformedAssetRequest(targetUrl: string, sessionCookies: string | null) {
  if (!sessionCookies) {
    return { targetUrl, sessionCookies };
  }

  try {
    const repairedTarget = new URL(targetUrl);
    if (!isEscapedAssetPath(repairedTarget.pathname) || !repairedTarget.pathname.endsWith('_')) {
      return { targetUrl, sessionCookies };
    }

    const assetSuffixMatch =
      sessionCookies.match(/([0-9]{6,}\.(?:css|js))(?:[?#].*)?$/i) ||
      sessionCookies.match(/([a-f0-9]{8,}\.(?:css|js))(?:[?#].*)?$/i);

    if (!assetSuffixMatch) {
      return { targetUrl, sessionCookies };
    }

    const assetSuffix = assetSuffixMatch[1];
    repairedTarget.pathname += assetSuffix;

    return {
      targetUrl: repairedTarget.toString(),
      sessionCookies: sessionCookies.slice(0, sessionCookies.length - assetSuffix.length),
    };
  } catch {
    return { targetUrl, sessionCookies };
  }
}

function rewriteHtmlDocument(
  html: string,
  target: URL,
  sessionCookies: string | null,
  upstreamReferer: string | null,
) {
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
          return `${prefix}${buildProxyUrl(resolved, sessionCookies, upstreamReferer)}${suffix}`;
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
        var sessionValue = params.get('session') || "";
        var upstreamRefererValue = params.get('upstreamReferer') || "";
        var baseProxyUrl = "/api/v1/proxy?session=" + encodeURIComponent(sessionValue) + (upstreamRefererValue ? "&upstreamReferer=" + encodeURIComponent(upstreamRefererValue) : "") + "&url=";
        var fallbackTargetUrl = "${target.toString()}";
        var currentUrlAttr = params.get('url');
        var targetUrl = fallbackTargetUrl;
        if (currentUrlAttr) {
          try { targetUrl = new URL(currentUrlAttr).toString(); } catch (e) {}
        }
        var targetOrigin = new URL(targetUrl).origin;

        function buildProxyAssetUrl(url) {
          return baseProxyUrl + encodeURIComponent(url);
        }

        function repairMalformedProxyUrl(url) {
          if (!url || typeof url !== 'string') {
            return url;
          }

          try {
            var normalizedUrl = url;
            if (normalizedUrl.startsWith(window.location.origin + '/api/v1/proxy')) {
              normalizedUrl = normalizedUrl.slice(window.location.origin.length);
            }

            if (!normalizedUrl.startsWith('/api/v1/proxy')) {
              return url;
            }

            var parsedUrl = new URL(normalizedUrl, window.location.origin);
            var proxiedTarget = parsedUrl.searchParams.get('url');
            var proxiedSession = parsedUrl.searchParams.get('session');

            if (!proxiedTarget || !proxiedSession) {
              return url;
            }

            var assetSuffixMatch = proxiedSession.match(/([0-9]{6,}\.(?:css|js))(?:[?#].*)?$/i)
              || proxiedSession.match(/([a-f0-9]{8,}\.(?:css|js))(?:[?#].*)?$/i);
            if (!assetSuffixMatch) {
              return url;
            }

            var targetUrlObject = new URL(proxiedTarget);
            if (!targetUrlObject.pathname.endsWith('_')) {
              return url;
            }

            var assetSuffix = assetSuffixMatch[1];
            var repairedSession = proxiedSession.slice(0, proxiedSession.length - assetSuffix.length);
            targetUrlObject.pathname += assetSuffix;
            parsedUrl.searchParams.set('url', targetUrlObject.toString());
            parsedUrl.searchParams.set('session', repairedSession);
            return parsedUrl.pathname + '?' + parsedUrl.searchParams.toString();
          } catch (e) {
            return url;
          }
        }

        function resolveUrl(url) {
          if (!url || typeof url !== 'string') return url;
          url = repairMalformedProxyUrl(url);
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
          if (url.startsWith('/api/v1/proxy')) {
            return url;
          }
          try {
            return new URL(url, targetUrl).toString();
          } catch (e) {
            return url;
          }
        }

        function rewriteUrl(url) {
          if (!url || typeof url !== 'string') return url;
          if (url.startsWith('ws:') || url.startsWith('wss:')) return url;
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
            resolvedUrl.startsWith('/api/v1/proxy')
          ) {
            return resolvedUrl;
          }
          if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://')) {
            return buildProxyAssetUrl(resolvedUrl);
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

          if (element.tagName === 'STYLE' && element.textContent) {
            var rewrittenStyleText = rewriteCssUrls(element.textContent);
            if (rewrittenStyleText !== element.textContent) {
              element.textContent = rewrittenStyleText;
            }
          }
        }

        function rewriteTree(root) {
          if (!root) {
            return;
          }

          rewriteElementAttributes(root);

          if (root.querySelectorAll) {
            root.querySelectorAll('[src], [href], [action], [srcset], [style], style').forEach(rewriteElementAttributes);
          }
        }

        function rewriteHtmlMarkup(markup) {
          if (typeof markup !== 'string' || !markup) {
            return markup;
          }

          return markup
            .replace(/\b(href|src|action)\s*=\s*(["'])([^"']*)["']/gi, function(match, attribute, quote, value) {
              var rewrittenValue = rewriteUrl(value);
              if (!rewrittenValue || rewrittenValue === value) {
                return match;
              }
              return attribute + '=' + quote + rewrittenValue + quote;
            })
            .replace(/\bstyle\s*=\s*(["'])([^"']*)["']/gi, function(match, quote, value) {
              var rewrittenStyle = rewriteCssUrls(value);
              if (rewrittenStyle === value) {
                return match;
              }
              return 'style=' + quote + rewrittenStyle + quote;
            });
        }

        var originalAppendChild = Node.prototype.appendChild;
        Node.prototype.appendChild = function(node) {
          rewriteTree(node);
          return originalAppendChild.call(this, node);
        };

        var originalInsertBefore = Node.prototype.insertBefore;
        Node.prototype.insertBefore = function(node, child) {
          rewriteTree(node);
          return originalInsertBefore.call(this, node, child);
        };

        var originalInsertAdjacentHTML = Element.prototype.insertAdjacentHTML;
        Element.prototype.insertAdjacentHTML = function(position, markup) {
          return originalInsertAdjacentHTML.call(this, position, rewriteHtmlMarkup(markup));
        };

        if (Document.prototype.write) {
          var originalDocumentWrite = Document.prototype.write;
          Document.prototype.write = function(markup) {
            var args = Array.prototype.slice.call(arguments).map(rewriteHtmlMarkup);
            return originalDocumentWrite.apply(this, args);
          };
        }

        if (Document.prototype.writeln) {
          var originalDocumentWriteln = Document.prototype.writeln;
          Document.prototype.writeln = function(markup) {
            var args = Array.prototype.slice.call(arguments).map(rewriteHtmlMarkup);
            return originalDocumentWriteln.apply(this, args);
          };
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
            }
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

        if (navigator.serviceWorker && navigator.serviceWorker.register) {
          var originalServiceWorkerRegister = navigator.serviceWorker.register.bind(navigator.serviceWorker);
          navigator.serviceWorker.register = function(scriptURL, options) {
            return originalServiceWorkerRegister(rewriteUrl(scriptURL) || scriptURL, options);
          };
        }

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
          attributeFilter: ['src', 'href', 'action', 'srcset', 'style']
        });

        rewriteTree(document.documentElement);

        [50, 250, 1000, 2500].forEach(function(delay) {
          setTimeout(function() {
            rewriteTree(document.documentElement);
          }, delay);
        });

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

        var originalWindowOpen = window.open;
        window.open = function(url, targetName, features) {
          return originalWindowOpen.call(window, rewriteUrl(url) || url, targetName, features);
        };
      })();
    </script>`,
  );
}

async function proxyHandler(req: NextRequest) {
  const urlParams = new URL(req.url).searchParams;
  const targetUrl = urlParams.get('url');
  const rawSessionCookies = urlParams.get('session');

  if (!targetUrl) {
    return new NextResponse('Missing url parameter', { status: 400 });
  }

  try {
    const repairedRequest = repairMalformedAssetRequest(targetUrl, rawSessionCookies);
    const sessionCookies = repairedRequest.sessionCookies;
    const resolvedTargetUrl = new URL(repairedRequest.targetUrl);
    const upstreamReferer = resolveUpstreamReferer(req, resolvedTargetUrl);

    if (isEscapedAssetPath(resolvedTargetUrl.pathname)) {
      logProxyEscape('escaped asset request', {
        target: resolvedTargetUrl.toString(),
        referer: upstreamReferer,
        destination: req.headers.get('sec-fetch-dest'),
        mode: req.headers.get('sec-fetch-mode'),
      });
    }

    const headers = new Headers();
    // Impersonate a standard browser
    headers.set('User-Agent', req.headers.get('User-Agent') || BROWSER_USER_AGENT);
    headers.set('Accept', resolveAcceptHeader(req, resolvedTargetUrl));
    headers.set('Accept-Language', 'en-US,en;q=0.9');

    // Only set origin if method is POST/PUT/PATCH/OPTIONS to avoid strict GET check failures
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      headers.set('Origin', new URL(upstreamReferer).origin);
    }
    headers.set('Referer', upstreamReferer);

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
      sessionCookies.split(';').forEach((c) => {
        const parts = c.split('=');
        const key = parts.shift()?.trim();
        if (key) cookieMap.set(key, parts.join('='));
      });
    }

    if (incomingCookies) {
      incomingCookies.split(';').forEach((c) => {
        const parts = c.split('=');
        const key = parts.shift()?.trim();
        if (key) cookieMap.set(key, parts.join('='));
      });
    }

    const combinedCookies = Array.from(cookieMap.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');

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

    if (isSpecialPassthroughResponse(resolvedTargetUrl)) {
      if (!contentType && resolvedTargetUrl.pathname.endsWith('.js')) {
        newHeaders.set('content-type', 'application/javascript; charset=utf-8');
      }

      return new NextResponse(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: newHeaders,
      });
    }

    if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
      const html = await response.text();
      const rewrittenHtml = rewriteHtmlDocument(
        html,
        resolvedTargetUrl,
        sessionCookies,
        upstreamReferer,
      );
      newHeaders.set('content-type', 'text/html; charset=utf-8');

      return new NextResponse(rewrittenHtml, {
        status: response.status,
        statusText: response.statusText,
        headers: newHeaders,
      });
    }

    if (isResponseTextRewritable(contentType)) {
      const body = await response.text();
      const emittedEscapes = collectEscapedAssetReferences(body);

      if (emittedEscapes.length > 0) {
        logProxyEscape('response emitted escaped assets', {
          source: resolvedTargetUrl.toString(),
          matches: emittedEscapes,
        });
      }

      const rewrittenBody = rewriteTextResponseBody(
        body,
        resolvedTargetUrl,
        sessionCookies,
        upstreamReferer,
      );
      const remainingEscapes = collectEscapedAssetReferences(rewrittenBody);

      if (remainingEscapes.length > 0) {
        logProxyEscape('response still contains escaped assets after rewrite', {
          source: resolvedTargetUrl.toString(),
          matches: remainingEscapes,
        });
      }

      return new NextResponse(rewrittenBody, {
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
