import { randomUUID } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import * as httpProxy from 'http-proxy';

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const CHALLENGE_SCRIPT_PREFIX = '/vpwarding-';
const PROXY_SESSION_IDLE_TTL_MS = 30 * 60 * 1000;
const PROXY_SESSION_MAX_TTL_MS = 6 * 60 * 60 * 1000;
const PROXY_HTTP_PATH_PREFIX = '/api/auction-accounts/copart-live/proxy/';
const PROXY_WS_PATH_PREFIX = '/api/auction-accounts/copart-live/proxy-ws/';

type CopartLiveProxySession = {
  id: string;
  accountId: string;
  targetUrl: string;
  upstreamReferer: string | null;
  cookieHeader: string;
  expiresAtMs: number;
  maxExpiresAtMs: number;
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
  return (
    hostname === 'copart.com' || hostname === 'www.copart.com' || hostname.endsWith('.copart.com')
  );
}

function isHcaptchaOrigin(target: URL) {
  const hostname = target.hostname.toLowerCase();
  return hostname === 'hcaptcha.com' || hostname.endsWith('.hcaptcha.com');
}

function isAllowedProxyOrigin(target: URL) {
  const hostname = target.hostname.toLowerCase();
  return isCopartOrigin(target) || hostname === 'cdn.cookielaw.org' || isHcaptchaOrigin(target);
}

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
    target.pathname.startsWith(CHALLENGE_SCRIPT_PREFIX) ||
    target.pathname.startsWith('/_Incapsula_Resource') ||
    target.searchParams.has('SWKMTFSR') ||
    target.searchParams.has('SWJIYLWA') ||
    isHcaptchaOrigin(target)
  );
}

function normalizeSessionMaxExpiry(cookieExpiresAt: string | null) {
  const fallback = Date.now() + PROXY_SESSION_MAX_TTL_MS;

  if (!cookieExpiresAt) {
    return fallback;
  }

  const parsed = new Date(cookieExpiresAt).getTime();

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.max(Date.now() + 60_000, Math.min(parsed, fallback));
}

function buildSessionLeaseExpiry(maxExpiresAtMs: number) {
  return Math.min(Date.now() + PROXY_SESSION_IDLE_TTL_MS, maxExpiresAtMs);
}

function mergeCookieHeaders(
  primary: string | null | undefined,
  secondary: string | null | undefined,
) {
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

  return Array.from(cookieMap.entries())
    .map(([key, value]) => `${key}=${value}`)
    .join('; ');
}

function rewriteEscapedAssetReference(
  value: string,
  sessionId: string,
  target: URL,
  upstreamReferer: string | null,
) {
  const normalizedValue = value.replace(/\\\//g, '/');

  if (!normalizedValue.startsWith('/')) {
    return value;
  }

  try {
    const rewrittenValue = buildProxyUrl(
      sessionId,
      new URL(normalizedValue, target),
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
  sessionId: string,
  target: URL,
  upstreamReferer: string | null,
) {
  const rewriteMatch = (rawValue: string) =>
    rewriteEscapedAssetReference(rawValue, sessionId, target, upstreamReferer);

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
  return ['text/css', 'text/plain'].some((type) => contentType.includes(type));
}

function buildProxyUrl(sessionId: string, target: URL, upstreamReferer: string | null = null) {
  const params = new URLSearchParams({ url: target.toString() });

  if (upstreamReferer) {
    params.set('upstreamReferer', upstreamReferer);
  }

  return `${PROXY_HTTP_PATH_PREFIX}${sessionId}?${params.toString()}`;
}

function buildProxyWebSocketUrlExpression(
  sessionId: string,
  targetExpression: string,
  upstreamRefererValue: string,
) {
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

function buildAuctionFocusScript() {
  return `
        (function() {
          var HIDDEN_SELECTOR = [
            'header',
            '#header',
            '.header-wrapper',
            '[data-uname="header"]',
            'footer',
            '#footer',
            '.footer-wrapper',
            '[data-uname="footer"]',
            '.cookie-consent-banner',
            '#cookie-consent',
            '.cookie-banner',
            '.smart-banner',
            '.app-banner',
            '.global-header',
            '.global-footer',
            '.site-header',
            '.site-footer',
            '.navbar',
            '.top-nav',
            '.subnav',
            '.main-nav',
            '.breadcrumb',
            '.breadcrumbs',
            '.side-nav',
            '.sidebar',
            '.left-rail',
            '.right-rail',
            '.sticky-rail',
            '.page-sidebar',
            '.page-tools',
            '.page-toolbar',
            '.hero',
            '.marketing-banner',
            '.promo-banner',
            '.ad-banner'
          ].join(', ');

          var ROOT_STYLE_ID = 'jxbidding-auction-focus-style';
          var KEEP_ATTR = 'data-jxbidding-auction-keep';
          var HIDE_ATTR = 'data-jxbidding-auction-hidden';
          var BID_PATTERNS = ['bid now', 'place bid', 'pre-bid', 'submit bid', 'join auction', 'current bid', 'max bid', 'your bid', 'increment'];
          var ROOT_HINT_PATTERNS = ['bid', 'auction', 'lane', 'lot', 'panel', 'dialog', 'modal', 'content', 'main'];
          var TOP_NAV_LABELS = ['dashboard', 'inventory', 'auctions', 'bid status', 'payments', 'locations', 'services', 'help center', 'sell your car'];
          var FOOTER_LABELS = ['get to know us', 'find a vehicle', 'auctions', 'services', 'support', 'connect with us'];
          var AUCTION_TOOLBAR_LABELS = ['auction view', 'small', 'large', 'full', 'add auction', 'classic view', 'my activity'];

          function hasAuctionContext() {
            var url = (window.location.href || '').toLowerCase();
            if (url.indexOf('auctiondashboard') >= 0 || url.indexOf('todaysauction') >= 0 || url.indexOf('/lot/') >= 0 || url.indexOf('auctionwidget') >= 0) {
              return true;
            }

            var text = (document.body && document.body.innerText ? document.body.innerText : '').toLowerCase();
            return text.indexOf('join auction') >= 0 || text.indexOf('bid now') >= 0 || text.indexOf('place bid') >= 0;
          }

          function ensureStyle() {
            if (!document.head || document.getElementById(ROOT_STYLE_ID)) {
              return;
            }

            var style = document.createElement('style');
            style.id = ROOT_STYLE_ID;
            style.textContent = [
              'html, body { width: 100% !important; min-height: 100% !important; overflow-x: hidden !important; background: #0f1115 !important; }',
              'body.jxbidding-auction-focus ' + HIDDEN_SELECTOR + ' { display: none !important; }',
              'body.jxbidding-auction-focus #root, body.jxbidding-auction-focus #app, body.jxbidding-auction-focus main, body.jxbidding-auction-focus [role="main"], body.jxbidding-auction-focus .auction-app, body.jxbidding-auction-focus .auction-dashboard, body.jxbidding-auction-focus .lane-auction, body.jxbidding-auction-focus .lot-details, body.jxbidding-auction-focus .lot-container, body.jxbidding-auction-focus .main-content, body.jxbidding-auction-focus .page-content, body.jxbidding-auction-focus .content-wrapper { width: 100% !important; max-width: none !important; margin: 0 !important; padding-left: 0 !important; padding-right: 0 !important; }',
              'body.jxbidding-auction-focus [' + HIDE_ATTR + '] { display: none !important; }',
              'body.jxbidding-auction-focus iframe { min-height: 720px !important; }'
            ].join('\n');
            document.head.appendChild(style);
          }

          function getNodeText(node) {
            if (!(node instanceof HTMLElement)) {
              return '';
            }

            return [
              node.innerText,
              node.textContent,
              node.getAttribute('aria-label'),
              node.getAttribute('title'),
              node.getAttribute('data-uname'),
              node.id,
              node.className,
              node.getAttribute('name'),
              node.getAttribute('placeholder')
            ].filter(Boolean).join(' ').toLowerCase();
          }

          function normalizeText(value) {
            return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
          }

          function countTextMatches(text, patterns) {
            return patterns.reduce(function(total, pattern) {
              return total + (text.indexOf(pattern) >= 0 ? 1 : 0);
            }, 0);
          }

          function isVisibleElement(node) {
            if (!(node instanceof HTMLElement)) {
              return false;
            }

            var style = window.getComputedStyle(node);
            if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity || '1') === 0) {
              return false;
            }

            var rect = node.getBoundingClientRect();
            return rect.width >= 24 && rect.height >= 16;
          }

          function clearFocusIsolation() {
            document.querySelectorAll('[' + HIDE_ATTR + ']').forEach(function(node) {
              if (!(node instanceof HTMLElement)) {
                return;
              }

              node.style.removeProperty('display');
              node.removeAttribute(HIDE_ATTR);
            });

            document.querySelectorAll('[' + KEEP_ATTR + ']').forEach(function(node) {
              if (node instanceof HTMLElement) {
                node.removeAttribute(KEEP_ATTR);
              }
            });
          }

          function hideRenderedChromeByText() {
            if (!document.body) {
              return;
            }

            Array.from(document.body.querySelectorAll('div, nav, section, aside, header, footer, table, ul')).forEach(function(node) {
              if (!(node instanceof HTMLElement) || !isVisibleElement(node) || node.hasAttribute(KEEP_ATTR)) {
                return;
              }

              var rect = node.getBoundingClientRect();
              if (rect.width < Math.min(window.innerWidth * 0.5, 320)) {
                return;
              }

              var text = normalizeText(node.innerText);
              if (!text) {
                return;
              }

              var topNavMatches = countTextMatches(text, TOP_NAV_LABELS);
              var footerMatches = countTextMatches(text, FOOTER_LABELS);
              var toolbarMatches = countTextMatches(text, AUCTION_TOOLBAR_LABELS);
              var nearTop = rect.top <= Math.max(window.innerHeight * 0.35, 260);
              var nearBottom = rect.bottom >= window.innerHeight * 0.65;
              var isTopNav = nearTop && rect.height <= 180 && topNavMatches >= 4;
              var isFooter = nearBottom && rect.height >= 80 && footerMatches >= 4;
              var isAuctionToolbar = nearTop && rect.height <= 120 && toolbarMatches >= 3;

              if (!isTopNav && !isFooter && !isAuctionToolbar) {
                return;
              }

              node.setAttribute(HIDE_ATTR, '');
              node.style.setProperty('display', 'none', 'important');
            });
          }

          function scoreBidCandidate(node) {
            if (!(node instanceof HTMLElement) || !isVisibleElement(node)) {
              return -1;
            }

            var text = getNodeText(node);
            if (!text) {
              return -1;
            }

            var score = 0;
            BID_PATTERNS.forEach(function(pattern) {
              if (text.indexOf(pattern) >= 0) {
                score += 5;
              }
            });

            if (node.matches('button, [role="button"], input, textarea')) {
              score += 2;
            }

            if (node.querySelector('button, [role="button"], input')) {
              score += 1;
            }

            return score;
          }

          function findFocusRoot() {
            var candidates = Array.from(document.querySelectorAll('button, [role="button"], input, textarea, [data-uname], [class*="bid"], [id*="bid"], [class*="auction"], [id*="auction"]'));
            var bestRoot = null;
            var bestScore = 0;

            candidates.forEach(function(node) {
              var nodeScore = scoreBidCandidate(node);
              if (nodeScore <= 0 || !(node instanceof HTMLElement)) {
                return;
              }

              var current = node;
              var depth = 0;
              while (current && current !== document.body && depth < 7) {
                var currentText = getNodeText(current);
                var rect = current.getBoundingClientRect();
                var currentScore = nodeScore;

                ROOT_HINT_PATTERNS.forEach(function(pattern) {
                  if (currentText.indexOf(pattern) >= 0) {
                    currentScore += 2;
                  }
                });

                if (rect.width >= 280) {
                  currentScore += 2;
                }

                if (rect.height >= 120) {
                  currentScore += 2;
                }

                if (rect.width >= window.innerWidth * 0.95) {
                  currentScore -= 1;
                }

                if (currentScore > bestScore) {
                  bestScore = currentScore;
                  bestRoot = current;
                }

                current = current.parentElement;
                depth += 1;
              }
            });

            return bestRoot;
          }

          function expandFocusPath(root) {
            var current = root;

            while (current && current instanceof HTMLElement) {
              current.setAttribute(KEEP_ATTR, '');
              current.style.setProperty('width', '100%', 'important');
              current.style.setProperty('max-width', 'none', 'important');
              current.style.setProperty('margin-left', '0', 'important');
              current.style.setProperty('margin-right', '0', 'important');
              current.style.setProperty('padding-left', '0', 'important');
              current.style.setProperty('padding-right', '0', 'important');

              if (current === document.body) {
                break;
              }

              var parent = current.parentElement;
              if (!parent) {
                break;
              }

              Array.from(parent.children).forEach(function(sibling) {
                if (!(sibling instanceof HTMLElement) || sibling === current) {
                  return;
                }

                if (sibling.tagName === 'SCRIPT' || sibling.tagName === 'STYLE' || sibling.tagName === 'LINK') {
                  return;
                }

                sibling.setAttribute(HIDE_ATTR, '');
              });

              current = parent;
            }
          }

          function normalizeAuctionLayout() {
            clearFocusIsolation();

            if (!hasAuctionContext()) {
              document.body && document.body.classList.remove('jxbidding-auction-focus');
              return;
            }

            if (!document.body) {
              return;
            }

            document.body.classList.add('jxbidding-auction-focus');

            document.querySelectorAll(HIDDEN_SELECTOR).forEach(function(node) {
              if (!(node instanceof HTMLElement)) {
                return;
              }

              var protectedPanel = node.closest('[data-uname*="bid"], [class*="bid"], [id*="bid"], [class*="auction"], [id*="auction"]');
              if (protectedPanel) {
                return;
              }

              node.style.setProperty('display', 'none', 'important');
            });

            hideRenderedChromeByText();

            var visiblePanels = Array.from(document.querySelectorAll([
              '[data-uname*="bid"]',
              '[class*="bid-panel"]',
              '[class*="live-auction"]',
              '[class*="auction-panel"]',
              '[class*="auction-lane"]',
              '[id*="bid-panel"]',
              '[id*="auction-panel"]'
            ].join(', ')));

            visiblePanels.forEach(function(node) {
              if (!(node instanceof HTMLElement)) {
                return;
              }

              node.style.setProperty('width', '100%', 'important');
              node.style.setProperty('max-width', 'none', 'important');
              node.style.setProperty('margin', '0', 'important');
            });

            var focusRoot = findFocusRoot();
            if (focusRoot) {
              expandFocusPath(focusRoot);
            }
          }

          ensureStyle();
          normalizeAuctionLayout();

          document.addEventListener('DOMContentLoaded', function() {
            ensureStyle();
            normalizeAuctionLayout();
          });

          window.addEventListener('load', normalizeAuctionLayout);

          var focusObserver = new MutationObserver(function() {
            ensureStyle();
            normalizeAuctionLayout();
          });

          if (document.documentElement) {
            focusObserver.observe(document.documentElement, {
              subtree: true,
              childList: true,
              attributes: true,
              attributeFilter: ['class', 'style']
            });
          }
        })();
  `;
}

function rewriteHtmlDocument(
  html: string,
  sessionId: string,
  target: URL,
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
          return `${prefix}${buildProxyUrl(sessionId, resolved, upstreamReferer)}${suffix}`;
        } catch {
          return match;
        }
      });
  };

  let rewritten = html;
  // Remove any meta-based Content-Security-Policy tags injected by the upstream
  // site. These meta tags can block loading of challenge scripts (hcaptcha,
  // Incapsula) when the document is proxied; strip them so the original
  // script tags can execute in the proxied context. Also remove report-only
  // variants.
  rewritten = rewritten.replace(
    /<meta[^>]*http-equiv=["']?Content-Security-Policy(?:-Report-Only)?["']?[^>]*>/gi,
    '',
  );
  rewritten = rewritten.replace(
    /<meta[^>]*name=["']?content-security-policy(?:-report-only)?["']?[^>]*>/gi,
    '',
  );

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
          return proxyUrl.toString();
        }

        function isAlreadyProxiedUrl(url) {
          if (!url || typeof url !== 'string') {
            return false;
          }

          try {
            var parsed = new URL(url, window.location.origin);
            return parsed.origin === window.location.origin && (
              parsed.pathname.startsWith('${PROXY_HTTP_PATH_PREFIX}${sessionId}') ||
              parsed.pathname.startsWith('${PROXY_WS_PATH_PREFIX}${sessionId}')
            );
          } catch (e) {
            return url.startsWith('${PROXY_HTTP_PATH_PREFIX}${sessionId}') || url.startsWith('${PROXY_WS_PATH_PREFIX}${sessionId}');
          }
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
            isAlreadyProxiedUrl(resolvedUrl)
          ) {
            return resolvedUrl;
          }
          
          if (url.startsWith('/vpwarding')) {
             return resolvedUrl; 
          }
          
          if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://')) {
            return buildProxyAssetUrl(resolvedUrl);
          }
          return resolvedUrl;
        }

        window.__JXB_PROXY_REWRITE_URL__ = rewriteUrl;
        window.__JXB_PROXY_SESSION_ID__ = ${JSON.stringify(sessionId)};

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

        var originalXhrOpen = XMLHttpRequest && XMLHttpRequest.prototype && XMLHttpRequest.prototype.open;
        if (typeof originalXhrOpen === 'function') {
          XMLHttpRequest.prototype.open = function() {
            var args = Array.prototype.slice.call(arguments);
            if (args[1] && typeof args[1] === 'string') {
              args[1] = rewriteUrl(args[1]);
            }
            return originalXhrOpen.apply(this, args);
          };
        }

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

        var originalDocumentWrite = Document.prototype.write;
        Document.prototype.write = function() {
          var args = Array.prototype.slice.call(arguments).map(function(value) {
            if (typeof value !== 'string') {
              return value;
            }

            return value
              .replace(/(src|href|action)=(["'])([^"']+)\\2/gi, function(match, attr, quote, rawUrl) {
                var rewritten = rewriteUrl(rawUrl);
                return rewritten && rewritten !== rawUrl ? attr + '=' + quote + rewritten + quote : match;
              })
              .replace(/url\(([^)]+)\)/gi, function(match, rawValue) {
                var trimmed = String(rawValue || '').trim();
                var unquoted = trimmed.replace(/^['"]|['"]$/g, '');
                var rewritten = rewriteUrl(unquoted);
                if (!rewritten || rewritten === unquoted) {
                  return match;
                }

                var quoteChar = trimmed.charAt(0) === '\'' || trimmed.charAt(0) === '"' ? trimmed.charAt(0) : '';
                return 'url(' + quoteChar + rewritten + quoteChar + ')';
              });
          });

          return originalDocumentWrite.apply(this, args);
        };

        var originalDocumentWriteln = Document.prototype.writeln;
        Document.prototype.writeln = function() {
          var args = Array.prototype.slice.call(arguments);
          args.push('\n');
          return Document.prototype.write.apply(this, args);
        };

        var OriginalWorker = window.Worker;
        if (OriginalWorker) {
          window.Worker = function(url, options) {
            var proxiedUrl = rewriteUrl(typeof url === 'string' ? url : String(url));
            return options === undefined ? new OriginalWorker(proxiedUrl) : new OriginalWorker(proxiedUrl, options);
          };
          window.Worker.prototype = OriginalWorker.prototype;
        }

        var OriginalSharedWorker = window.SharedWorker;
        if (OriginalSharedWorker) {
          window.SharedWorker = function(url, options) {
            var proxiedUrl = rewriteUrl(typeof url === 'string' ? url : String(url));
            return options === undefined
              ? new OriginalSharedWorker(proxiedUrl)
              : new OriginalSharedWorker(proxiedUrl, options);
          };
          window.SharedWorker.prototype = OriginalSharedWorker.prototype;
        }

        if (navigator && typeof navigator.sendBeacon === 'function') {
          var originalSendBeacon = navigator.sendBeacon.bind(navigator);
          navigator.sendBeacon = function(url, data) {
            return originalSendBeacon(rewriteUrl(typeof url === 'string' ? url : String(url)) || url, data);
          };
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
      ${buildAuctionFocusScript()}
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
      this.logger.warn(
        `Copart live websocket proxy failed: ${error instanceof Error ? error.message : error}`,
      );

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
    const maxExpiresAtMs = normalizeSessionMaxExpiry(input.cookieExpiresAt);

    this.sessions.set(id, {
      id,
      accountId: input.accountId,
      targetUrl: input.targetUrl,
      upstreamReferer: input.upstreamReferer,
      cookieHeader: input.cookieHeader,
      expiresAtMs: buildSessionLeaseExpiry(maxExpiresAtMs),
      maxExpiresAtMs,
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
      res
        .status(410)
        .send('Copart live proxy session expired. Refresh the auction session and try again.');
      return;
    }

    try {
      const target = this.resolveHttpTarget(req.query.url, session.targetUrl);
      const targetUrl = new URL(target);
      const upstreamReferer = this.resolveUpstreamReferer(
        req.query.upstreamReferer,
        session.upstreamReferer,
        targetUrl,
      );
      const response = await fetch(
        target,
        this.buildFetchOptions(req, target, upstreamReferer, session.cookieHeader),
      );
      // In development, surface upstream non-OK responses to server logs to aid
      // debugging of reasons why resources (e.g. _Incapsula_Resource) return 404
      // when proxied.
      const contentTypeHeader = response.headers.get('content-type') || '';
      const isScriptDest = (req.header('sec-fetch-dest') || '').toLowerCase() === 'script';

      if (process.env.NODE_ENV !== 'production' && (response.status >= 400 || isScriptDest)) {
        try {
          // collect headers
          const headers: Record<string, string> = {};
          response.headers.forEach((v, k) => (headers[k] = v));

          let snippet = '';
          if (
            contentTypeHeader.includes('text') ||
            contentTypeHeader.includes('html') ||
            contentTypeHeader.includes('json')
          ) {
            const text = await response.clone().text();
            snippet = text.slice(0, 2048);
          } else {
            snippet = `<binary ${contentTypeHeader}>`;
          }

          this.logger.warn(
            `Copart live proxy upstream response for ${target} status=${response.status} dest=${isScriptDest ? 'script' : 'other'} headers=${JSON.stringify(
              headers,
            )} snippet=${snippet}`,
          );
        } catch (logErr) {
          // ignore logging errors
        }
      }
      const contentType = response.headers.get('content-type') || '';
      const destination = (req.header('sec-fetch-dest') || '').toLowerCase();

      this.mergeUpstreamSetCookiesIntoSession(session, response);

      res.removeHeader('X-Frame-Options');
      res.removeHeader('Content-Security-Policy');
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      res.setHeader('Cache-Control', 'no-store');
      res.status(response.status);

      this.copyResponseHeaders(req, res, response, {
        sessionId,
        targetUrl,
        upstreamReferer,
      });

      if (
        isSpecialPassthroughResponse(targetUrl) ||
        contentType.startsWith('application/javascript') ||
        destination === 'script'
      ) {
        const body = Buffer.from(await response.arrayBuffer());
        res.send(body);
        return;
      }

      if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
        const html = await response.text();
        res
          .type('text/html; charset=utf-8')
          .send(rewriteHtmlDocument(html, sessionId, new URL(target), upstreamReferer));
        return;
      }

      if (isResponseTextRewritable(contentType) && destination !== 'script') {
        const body = await response.text();
        const emittedEscapes = collectEscapedAssetReferences(body);
        if (emittedEscapes.length > 0) {
          this.logger.log(
            `Copart live proxy rewrote ${emittedEscapes.length} escaped asset references for ${targetUrl.toString()}`,
          );
        }

        res.send(rewriteTextResponseBody(body, sessionId, targetUrl, upstreamReferer));
        return;
      }

      res.send(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Copart live proxy request failed.';
      const status = /Only approved https upstream URLs can be proxied/i.test(message) ? 400 : 502;
      const destination = (req.header('sec-fetch-dest') || '').toLowerCase();

      this.logger.warn(`Copart live proxy request failed: ${message}`);

      res.status(status);
      if (destination === 'script') {
        res
          .type('application/javascript; charset=utf-8')
          .send(`throw new Error(${JSON.stringify(message)});`);
        return;
      }

      res.type('text/plain; charset=utf-8').send(message);
    }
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

    const upstreamReferer = this.resolveUpstreamReferer(
      requestUrl.searchParams.get('upstreamReferer'),
      session.upstreamReferer,
      target,
    );
    const mergedCookies = mergeCookieHeaders(
      session.cookieHeader,
      this.stripBidnixCookies(req.headers.cookie),
    );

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

    const now = Date.now();

    if (session.expiresAtMs <= now || session.maxExpiresAtMs <= now) {
      this.sessions.delete(sessionId);
      return null;
    }

    session.expiresAtMs = buildSessionLeaseExpiry(session.maxExpiresAtMs);

    return session;
  }

  private cleanupExpiredSessions() {
    const now = Date.now();

    for (const [sessionId, session] of this.sessions.entries()) {
      if (session.expiresAtMs <= now || session.maxExpiresAtMs <= now) {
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
    const candidate =
      typeof rawTarget === 'string' && rawTarget.trim().length > 0
        ? rawTarget.trim()
        : fallbackTarget;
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

  private buildFetchOptions(
    req: ExpressRequest,
    targetUrl: string,
    upstreamReferer: string,
    cookieHeader: string,
  ): RequestInit {
    const headers = new Headers();
    headers.set('User-Agent', BROWSER_USER_AGENT);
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

    const combinedCookies = mergeCookieHeaders(
      cookieHeader,
      this.stripBidnixCookies(req.header('cookie')),
    );
    if (combinedCookies) {
      headers.set('Cookie', combinedCookies);
    }

    const body = this.buildRequestBody(req);

    return {
      method: req.method,
      headers,
      redirect: 'manual',
      ...(body !== undefined ? { body: body as BodyInit } : {}),
    };
  }

  private stripBidnixCookies(rawCookieHeader: string | undefined): string | undefined {
    if (!rawCookieHeader) {
      return undefined;
    }

    const filtered = rawCookieHeader
      .split(';')
      .map((part) => part.trim())
      .filter((part) => {
        if (!part) return false;
        const name = part.split('=')[0]?.trim().toLowerCase() ?? '';
        return !name.startsWith('jxbidding_');
      });

    return filtered.length > 0 ? filtered.join('; ') : undefined;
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

    if (
      contentType.includes('application/x-www-form-urlencoded') &&
      req.body &&
      typeof req.body === 'object'
    ) {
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

  private extractSetCookieHeaders(response: globalThis.Response): string[] {
    const responseHeaders = response.headers as Headers & { getSetCookie?: () => string[] };
    return responseHeaders.getSetCookie
      ? responseHeaders.getSetCookie()
      : response.headers.get('set-cookie')?.split(/,(?=\s*[a-zA-Z0-9_-]+\=)/) || [];
  }

  private mergeUpstreamSetCookiesIntoSession(
    session: CopartLiveProxySession,
    response: globalThis.Response,
  ) {
    const setCookieHeaders = this.extractSetCookieHeaders(response);
    if (setCookieHeaders.length === 0) {
      return;
    }

    const pairs = setCookieHeaders
      .map((header) => header.split(';')[0]?.trim())
      .filter((pair): pair is string => Boolean(pair && pair.includes('=')));

    if (pairs.length > 0) {
      session.cookieHeader = mergeCookieHeaders(session.cookieHeader, pairs.join('; '));
    }
  }

  private rewriteLocationHeader(
    rawLocation: string,
    context?: { sessionId: string; targetUrl: URL; upstreamReferer: string },
  ): string {
    if (!context) {
      return rawLocation;
    }

    try {
      const resolved = new URL(rawLocation, context.targetUrl);
      if (resolved.protocol === 'https:' && isAllowedProxyOrigin(resolved)) {
        return buildProxyUrl(context.sessionId, resolved, context.upstreamReferer);
      }
    } catch {
      // Leave malformed Location values unchanged.
    }

    return rawLocation;
  }

  private copyResponseHeaders(
    req: ExpressRequest,
    res: ExpressResponse,
    response: globalThis.Response,
    redirectContext?: { sessionId: string; targetUrl: URL; upstreamReferer: string },
  ) {
    const rewrittenCookies = this.rewriteSetCookieHeaders(req, response);

    response.headers.forEach((value, key) => {
      const normalizedKey = key.toLowerCase();

      if (
        normalizedKey === 'set-cookie' ||
        normalizedKey === 'x-frame-options' ||
        normalizedKey === 'content-security-policy' ||
        normalizedKey === 'content-encoding' ||
        normalizedKey === 'content-length' ||
        normalizedKey === 'transfer-encoding'
      ) {
        return;
      }

      if (normalizedKey === 'location') {
        res.setHeader(key, this.rewriteLocationHeader(value, redirectContext));
        return;
      }

      res.setHeader(key, value);
    });

    if (rewrittenCookies.length > 0) {
      res.setHeader('Set-Cookie', rewrittenCookies);
    }
  }

  private rewriteSetCookieHeaders(req: ExpressRequest, response: globalThis.Response) {
    const setCookieHeaders = this.extractSetCookieHeaders(response);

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
