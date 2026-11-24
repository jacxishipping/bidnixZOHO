'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  shell,
  ipcMain,
  Tray,
  nativeImage,
  Notification,
  protocol,
} = require('electron');
const os = require('node:os');
const { autoUpdater } = require('electron-updater');
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// In development, use an alternate userData directory to avoid permission
// issues with the installed app's cache folder. This must be set before
// `app.whenReady()` is called so Chromium uses the alternate path for its
// disk cache and profile data.
try {
  if (!app.isPackaged) {
    const devUserData = path.join(os.homedir(), '.jx-desktop-userdata-dev');
    app.setPath('userData', devUserData);
    console.log('Using dev userData path:', devUserData);
  }
} catch (err) {
  console.warn('Failed to set dev userData path', err?.message || err);
}

const DEFAULT_APP_URL = 'https://j-xbidding.vercel.app';
const APP_URL = process.env.JXBIDDING_DESKTOP_URL || DEFAULT_APP_URL;
const allowedOrigin = new URL(APP_URL).origin;

let mainWindow;
let tray;
let isQuitting = false;

// Ensure we have rasterized PNG/ICO assets available. If SVG placeholders exist
// in `desktop/assets`, rasterize them to PNG via Electron's nativeImage and
// write both PNG and a simple ICO wrapper so Windows has a usable icon.
function ensureIcons() {
  try {
    const assetsDir = path.join(__dirname, '..', 'assets');
    const svgs = [{ name: 'tray-icon' }, { name: 'notification-icon' }];

    for (const { name } of svgs) {
      const svgPath = path.join(assetsDir, `${name}.svg`);
      const pngPath = path.join(assetsDir, `${name}.png`);
      const icoPath = path.join(assetsDir, `${name}.ico`);

      if (!fs.existsSync(svgPath)) {
        continue;
      }

      try {
        const svgSource = fs.readFileSync(svgPath, 'utf8');
        // Build a data URL for the SVG and let nativeImage rasterize it.
        const dataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svgSource)}`;
        const img = nativeImage.createFromDataURL(dataUrl);
        const pngBuffer = img.toPNG();

        // Write PNG if missing or out-of-date.
        if (!fs.existsSync(pngPath)) {
          fs.writeFileSync(pngPath, pngBuffer);
        }

        // Create a minimal ICO file that embeds a single PNG image (supported
        // by modern Windows). This is a simple wrapper: ICONDIR + ICONDIRENTRY
        // + PNG data.
        const pngSize = pngBuffer.length;
        const icoHeader = Buffer.alloc(6);
        // reserved
        icoHeader.writeUInt16LE(0, 0);
        // type 1 = icon
        icoHeader.writeUInt16LE(1, 2);
        // number of images
        icoHeader.writeUInt16LE(1, 4);

        const entry = Buffer.alloc(16);
        // width/height (0 means 256)
        entry.writeUInt8(32, 0); // width
        entry.writeUInt8(32, 1); // height
        entry.writeUInt8(0, 2); // color count
        entry.writeUInt8(0, 3); // reserved
        // planes (for PNG can be 0)
        entry.writeUInt16LE(1, 4);
        // bit count
        entry.writeUInt16LE(32, 6);
        // size in bytes
        entry.writeUInt32LE(pngSize, 8);
        // offset (6 + 16)
        entry.writeUInt32LE(6 + 16, 12);

        const icoBuffer = Buffer.concat([icoHeader, entry, pngBuffer], 6 + 16 + pngSize);
        if (!fs.existsSync(icoPath)) {
          fs.writeFileSync(icoPath, icoBuffer);
        }
      } catch (err) {
        // Non-fatal; continue with existing assets.
        console.warn('ensureIcons: failed for', name, err?.message || err);
      }
    }
  } catch (err) {
    console.warn('ensureIcons: unexpected error', err?.message || err);
  }
}

function isAllowedNavigation(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    return parsed.origin === allowedOrigin;
  } catch {
    return false;
  }
}

function resolveAppUrl(targetUrl) {
  try {
    return new URL(targetUrl, APP_URL).toString();
  } catch {
    return null;
  }
}

function summarizeTargetUrl(value) {
  try {
    const parsed = new URL(value);
    return {
      host: parsed.host,
      path: parsed.pathname,
      hasQuery: Boolean(parsed.search),
    };
  } catch {
    return {
      host: null,
      path: null,
      hasQuery: false,
    };
  }
}

const COPART_FOCUS_LAYOUT_SCRIPT = `
  (function() {
    if (window.__JXB_COPART_FOCUS_LAYOUT__) {
      return true;
    }

    window.__JXB_COPART_FOCUS_LAYOUT__ = true;

    var STYLE_ID = 'jxb-copart-focus-layout-style';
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
      '.breadcrumbs'
    ].join(', ');

    function injectStyle() {
      if (!document.head || document.getElementById(STYLE_ID)) {
        return;
      }

      var style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = [
        'html, body { width: 100% !important; min-height: 100% !important; overflow-x: hidden !important; }',
        'body ' + HIDDEN_SELECTOR + ' { display: none !important; }',
        'body #root, body #app, body main, body [role="main"], body .auction-app, body .auction-dashboard, body .main-content, body .content-wrapper {',
        '  width: 100% !important; max-width: none !important; margin: 0 !important; padding-left: 0 !important; padding-right: 0 !important;',
        '}',
        '/* JXbidding overrides for g2auctions.html */',
        'body { background-color: #f4f7f9 !important; font-family: "Inter", system-ui, -apple-system, sans-serif !important; }',

        '/* HERO HEADER */',
        'div.container-fluid.ng-star-inserted { background: rgb(255, 255, 255) !important; color: white !important; border-bottom: 0.5px solid rgba(212, 175, 53, 0.05) !important; position: relative; z-index: 10; height: 60px !important; align-items: center !important; }',
        'div.container-fluid.ng-star-inserted::before { content: "Bidnix Auctions"; display: block !important; font-size: 24px !important; font-weight: 800 !important; color: rgb(29, 29, 32) !important; margin: 8px 12px 15px 12px !important; letter-spacing: 0.5px !important; }',
        'div.container-fluid.ng-star-inserted ul.list-group, ul.list-group-horizontal.topbreadcrumb.p-0 { display: none !important; }' /* Hide all the header buttons and breadcrumbs completely */
      ].join('\\n');

      document.head.appendChild(style);
    }

    injectStyle();
    if (!document.getElementById(STYLE_ID)) {
      document.addEventListener('DOMContentLoaded', injectStyle, { once: true });
      window.addEventListener('load', injectStyle, { once: true });
    }

    return true;
  })();
`;

const COPART_JOIN_AUCTION_SCRIPT = `
  (function() {
    if (window.__JXB_COPART_JOIN_AUCTION__) {
      return true;
    }

    window.__JXB_COPART_JOIN_AUCTION__ = true;

    var BUTTON_CLASS = 'jxb-join-auction-btn';
    var STYLE_ID = 'jxb-join-auction-styles';
    var CONTAINER_SELECTOR = '.list-view__row, .auction-lane-container, .widget-container, .lane-widget';
    var LOGO_URL = 'https://bidmanager.io/logo.svg';

    function normalizeText(value) {
      return String(value || '').replace(/\\s+/g, ' ').trim();
    }

    function getText(selectors, container) {
      for (var index = 0; index < selectors.length; index += 1) {
        var element = container.querySelector(selectors[index]);
        var text = normalizeText(element && (element.textContent || element.innerText));
        if (text) return text;
      }
      return '';
    }

    function getLaneMetadata(container) {
      return {
        auctionId: normalizeText(
          container.getAttribute('data-auction-id') ||
          container.getAttribute('data-sale-id') ||
          container.getAttribute('data-auctionid') ||
          getText(['[data-auction-id]', '[data-sale-id]', '[data-uname*="auction" i]'], container)
        ),
        lane: normalizeText(
          container.getAttribute('data-lane') ||
          getText(['[data-bind*="Lane" i]', '[data-uname*="lane" i]', '[class*="lane" i]', '.lane-name'], container)
        )
      };
    }

    function findNativeJoinButton(container) {
      return container.querySelector('.js-add-item') ||
        container.querySelector('button[data-uname*="join" i]') ||
        container.querySelector('button[class*="join" i]') ||
        container.querySelector('[role="button"][data-uname*="join" i]') ||
        container.querySelector('a[href*="join" i]');
    }

    function triggerNativeJoin(auctionId, lane) {
      var containers = document.querySelectorAll(CONTAINER_SELECTOR);
      for (var index = 0; index < containers.length; index += 1) {
        var container = containers[index];
        var metadata = getLaneMetadata(container);
        if (metadata.auctionId !== auctionId || metadata.lane !== lane) continue;

        var nativeButton = findNativeJoinButton(container);
        if (!nativeButton) return false;

        ['pointerdown', 'mousedown', 'mouseup', 'click'].forEach(function(type) {
          nativeButton.dispatchEvent(new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            view: window
          }));
        });
        if (typeof nativeButton.click === 'function') nativeButton.click();
        return true;
      }
      return false;
    }

    function requestJoin(auctionId, lane) {
      window.postMessage('JOINAUCTION__' + auctionId + '_' + lane, window.location.origin);
    }

    function ensureStyle() {
      if (document.getElementById(STYLE_ID)) return;

      var style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = [
        '.jxb-join-auction-btn {',
        '  appearance: none !important;',
        '  align-items: center !important;',
        '  background: #d4a017 !important;',
        '  border: 0 !important;',
        '  border-radius: 6px !important;',
        '  color: #111827 !important;',
        '  cursor: pointer !important;',
        '  display: inline-flex !important;',
        '  font: 700 13px/1.1 system-ui, sans-serif !important;',
        '  gap: 8px !important;',
        '  margin: 8px !important;',
        '  min-height: 36px !important;',
        '  padding: 0 14px !important;',
        '  position: relative !important;',
        '  z-index: 2147483647 !important;',
        '}',
        '.jxb-join-auction-btn .jxb-join-auction-logo {',
        '  display: block !important;',
        '  height: 18px !important;',
        '  max-width: 86px !important;',
        '  object-fit: contain !important;',
        '  width: auto !important;',
        '}'
      ].join('\\n');
      (document.head || document.documentElement).appendChild(style);
    }

    function insertJoinButtons() {
      var containers = document.querySelectorAll(CONTAINER_SELECTOR);
      Array.prototype.forEach.call(containers, function(container) {
        if (container.querySelector('.' + BUTTON_CLASS)) return;

        var metadata = getLaneMetadata(container);
        if (!metadata.auctionId || !metadata.lane || !findNativeJoinButton(container)) return;

        var button = document.createElement('button');
        button.type = 'button';
        button.className = BUTTON_CLASS;
        button.innerHTML = '<img class="jxb-join-auction-logo" src="' + LOGO_URL + '" alt="Bidnix" /><span>Join Auction</span>';
        button.addEventListener('click', function(event) {
          event.preventDefault();
          event.stopPropagation();
          if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
          var latestMetadata = getLaneMetadata(container);
          requestJoin(latestMetadata.auctionId, latestMetadata.lane);
        }, true);
        container.prepend(button);
      });
    }

    window.__JXB_TRIGGER_COPART_JOIN__ = triggerNativeJoin;
    var observer = new MutationObserver(function() {
      ensureStyle();
      insertJoinButtons();
    });

    function init() {
      if (!document.body) {
        window.requestAnimationFrame(init);
        return;
      }
      observer.observe(document.body, { childList: true, subtree: true });
      ensureStyle();
      insertJoinButtons();
    }

    function normalizeText(value) {
      return String(value || '').replace(/\\s+/g, ' ').trim();
    }

    function extractLotNumber() {
      var urlMatch = window.location.href.match(/(?:\\/lot\\/|[?&]lotNumber=)(\\d{6,})/i);
      if (urlMatch) return urlMatch[1];

      var textMatch = normalizeText(document.body && document.body.innerText).match(/lot\\s*#?\\s*(\\d{6,})/i);
      return textMatch ? textMatch[1] : '';
    }

    function extractBidAmount() {
      var amountNode = document.querySelector('.current-bid-amount, [data-uname="bidAmount"]');
      var amountText = normalizeText(amountNode && (amountNode.textContent || amountNode.innerText));
      var amount = Number.parseFloat(amountText.replace(/[^0-9.]/g, ''));
      return Number.isFinite(amount) && amount > 0 ? amount : 0;
    }

    function notifyBidConfirmed() {
      if (window.__JXB_DESKTOP_BID_CONFIRMED__) return;

      var pageText = normalizeText(document.body && document.body.innerText).toLowerCase();
      var confirmed = /bid (?:has been )?(?:placed|submitted|accepted|confirmed)|you are (?:the )?high bidder/.test(pageText);

      if (!confirmed) return;

      var lotNumber = extractLotNumber();
      var amount = extractBidAmount();
      if (!lotNumber || !amount) return;

      window.__JXB_DESKTOP_BID_CONFIRMED__ = true;
      window.postMessage(
        'BIDCONFIRMED__' + JSON.stringify({ lotNumber: lotNumber, amount: amount, currentUrl: window.location.href }),
        window.location.origin,
      );
    }

    init();
    window.setInterval(notifyBidConfirmed, 1000);
    return true;
  })();
`;

const COPART_FOCUS_LAYOUT_BOOTSTRAP = `${COPART_FOCUS_LAYOUT_SCRIPT}\n${COPART_JOIN_AUCTION_SCRIPT}`;

function isCopartCookieDomain(domain, parsedRoot) {
  const normalizedDomain = String(domain || '')
    .trim()
    .replace(/^\./, '')
    .toLowerCase();
  const rootHost = parsedRoot.hostname.replace(/^\./, '').toLowerCase();

  if (!normalizedDomain) {
    return rootHost.endsWith('copart.com');
  }

  return normalizedDomain === 'copart.com' || normalizedDomain.endsWith('.copart.com');
}

function getAuctionCookieKey(cookie, fallbackDomain) {
  return [
    String(cookie.domain || fallbackDomain || '')
      .trim()
      .toLowerCase(),
    String(cookie.path || '/'),
    String(cookie.name || ''),
  ].join(':');
}

function dedupeAuctionCookies(cookies, parsedRoot) {
  const dedupedCookies = new Map();
  const fallbackDomain = `.${parsedRoot.hostname.replace('www.', '')}`;

  for (const cookie of cookies) {
    if (!cookie || typeof cookie.name !== 'string' || typeof cookie.value !== 'string') {
      continue;
    }

    const resolvedDomain =
      typeof cookie.domain === 'string' && cookie.domain ? cookie.domain : fallbackDomain;

    if (!isCopartCookieDomain(resolvedDomain, parsedRoot)) {
      continue;
    }

    dedupedCookies.set(getAuctionCookieKey({ ...cookie, domain: resolvedDomain }, fallbackDomain), {
      ...cookie,
      domain: resolvedDomain,
    });
  }

  return Array.from(dedupedCookies.values());
}

function normalizeAuctionCookies(cookies, _cookieHeader, parsedRoot) {
  if (Array.isArray(cookies) && cookies.length > 0) {
    return dedupeAuctionCookies(
      cookies.map((cookie) => ({
        name: cookie.name,
        value: cookie.value,
        domain: typeof cookie.domain === 'string' && cookie.domain ? cookie.domain : undefined,
        path: typeof cookie.path === 'string' && cookie.path ? cookie.path : '/',
        expires:
          typeof cookie.expirationDate === 'number'
            ? cookie.expirationDate
            : typeof cookie.expires === 'number'
              ? cookie.expires
              : undefined,
        secure: typeof cookie.secure === 'boolean' ? cookie.secure : true,
        httpOnly: Boolean(cookie.httpOnly),
        sameSite: typeof cookie.sameSite === 'string' ? cookie.sameSite : undefined,
      })),
      parsedRoot,
    );
  }

  return [];
}

function toElectronSameSite(sameSite) {
  switch (String(sameSite || '').toLowerCase()) {
    case 'strict':
      return 'strict';
    case 'lax':
      return 'lax';
    case 'none':
      return 'no_restriction';
    default:
      return 'unspecified';
  }
}

function getCookieUrl(cookie, parsedRoot) {
  let hostname = String(cookie.domain || '')
    .trim()
    .replace(/^\./, '');
  if (!hostname) {
    hostname = parsedRoot.hostname.replace(/^\./, '');
  }

  // If domain is .copart.com or copart.com, ensure hostname is www.copart.com or copart.com
  // so set() accepts both domain-scoped and host-specific cookies without URL mismatched host error
  const scheme = cookie.secure === false ? 'http' : 'https';
  const pathname = cookie.path?.startsWith('/') ? cookie.path : `/${cookie.path || ''}`;
  return `${scheme}://${hostname}${pathname}`;
}

async function fetchAndApplyCopartWarmupCookies(session, flowId) {
  const warmupUrl = 'https://www.copart.com/auctionDashboard?auctionDetails=23-CC';
  console.info(
    `[desktop-auction ${flowId}] opening background warmup window to fetch fresh Copart cookies: ${warmupUrl}`,
  );

  const bgWindow = new BrowserWindow({
    show: false,
    webPreferences: {
      session,
      partition: session.partition,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  bgWindow.webContents.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  );

  try {
    // Ignore ERR_ABORTED (-3) which happens naturally on HTTP redirects (e.g. copart.com -> g2auction.copart.com)
    await bgWindow.loadURL(warmupUrl).catch((error) => {
      const code = error?.code || error?.errno;
      const message = error?.message || String(error);
      if (code === 'ERR_ABORTED' || message.includes('ERR_ABORTED')) {
        console.info(
          `[desktop-auction ${flowId}] Warmup URL redirected normally (ERR_ABORTED expected)`,
        );
      } else {
        console.warn(`[desktop-auction ${flowId}] Warmup load navigation error:`, message);
      }
    });

    // Allow the dashboard navigation to settle before reading its URL-scoped cookies.
    await new Promise((resolve) => setTimeout(resolve, 4000));

    const dashboardCookies = await session.cookies.get({ url: warmupUrl });

    console.log(
      `[desktop-auction ${flowId}] DASHBOARD-ONLY COOKIES FROM ${warmupUrl} (${dashboardCookies.length}):`,
    );
    console.log(JSON.stringify(dashboardCookies, null, 2));

    // The warmup navigation can also create G2 and third-party cookies. Remove those
    // and retain only the cookies that the dashboard URL itself can receive.
    await session.clearStorageData({ storages: ['cookies'] });
    await Promise.all(
      dashboardCookies.map((cookie) =>
        session.cookies.set({
          url: getCookieUrl(cookie, new URL(warmupUrl)),
          name: cookie.name,
          value: cookie.value,
          domain: cookie.domain,
          path: cookie.path,
          secure: cookie.secure,
          httpOnly: cookie.httpOnly,
          sameSite: cookie.sameSite,
          ...(typeof cookie.expirationDate === 'number' && cookie.expirationDate > 0
            ? { expirationDate: cookie.expirationDate }
            : {}),
        }),
      ),
    );

    console.info(
      `[desktop-auction ${flowId}] retained ${dashboardCookies.length} dashboard-only cookies for the G2 window`,
    );
  } catch (error) {
    console.warn(
      `[desktop-auction ${flowId}] Background warmup cookie fetch error:`,
      error?.message || error,
    );
  } finally {
    if (!bgWindow.isDestroyed()) {
      bgWindow.destroy();
    }
  }
}

async function applyAuctionWindowCookies(
  session,
  parsedRoot,
  cookies,
  cookieHeader,
  flowId = 'unknown',
) {
  const incomingCookies = normalizeAuctionCookies(cookies, cookieHeader, parsedRoot);

  if (incomingCookies.length === 0) {
    console.info(`[desktop-auction ${flowId}] no structured Copart cookies provided`);
    return [];
  }

  console.info(`[desktop-auction ${flowId}] applying cookies`, {
    count: incomingCookies.length,
    host: parsedRoot.host,
  });

  await Promise.all(
    incomingCookies.map(async (cookie) => {
      try {
        const cookieUrl = getCookieUrl(cookie, parsedRoot);
        const cookieDetails = {
          url: cookieUrl,
          name: cookie.name,
          value: cookie.value,
          path: cookie.path || '/',
          httpOnly: cookie.httpOnly,
          secure: cookie.secure,
          sameSite: toElectronSameSite(cookie.sameSite),
          ...(typeof cookie.expires === 'number' && cookie.expires > 0
            ? { expirationDate: cookie.expires }
            : {}),
        };

        if (cookie.domain) {
          cookieDetails.domain = cookie.domain;
        }

        await session.cookies.set(cookieDetails);
      } catch (error) {
        const message = error?.message || String(error);

        if (/EXCLUDE_OVERWRITE_HTTP_ONLY|HttpOnly/i.test(message)) {
          // Keep existing protected cookie and continue with others.
          return;
        }

        console.warn(`Failed to seed auction cookie ${cookie.name}: ${message}`);
      }
    }),
  );

  console.info(`[desktop-auction ${flowId}] cookie apply completed`);
  return incomingCookies;
}

let activeAuctionWindow = null;

function isAllowedCopartHost(hostname) {
  const normalized = String(hostname || '').toLowerCase();
  return normalized === 'copart.com' || normalized.endsWith('.copart.com');
}

function isAllowedAuctionUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'copart.com' ||
      host.endsWith('.copart.com') ||
      host === 'hcaptcha.com' ||
      host.endsWith('.hcaptcha.com')
    );
  } catch {
    return false;
  }
}

function openExternalSafe(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      console.warn('[desktop-security] blocked external URL with disallowed protocol', {
        protocol: parsed.protocol,
      });
      return;
    }
    void shell.openExternal(parsed.toString());
  } catch {
    // Ignore malformed URLs.
  }
}

function isMainWindowSender(event) {
  return Boolean(
    mainWindow && !mainWindow.isDestroyed() && event?.sender === mainWindow.webContents,
  );
}

function createAuctionWindow({
  targetUrl,
  cookieHeader,
  cookies,
  focusAuctionLayout,
  navigateAfterLoadUrl,
}) {
  // Let it open Copart directly without checking if it's the "allowedOrigin" (which is JXBidding)
  // because this explicit window is fundamentally designed to hold Copart!
  let parsedUrl;
  let parsedTargetObj;
  try {
    parsedTargetObj = new URL(targetUrl);
    parsedUrl = parsedTargetObj.toString();
  } catch {
    console.warn('[desktop-auction] invalid target URL payload', {
      targetUrl: String(targetUrl || ''),
    });
    return false;
  }

  if (parsedTargetObj.protocol !== 'https:' || !isAllowedCopartHost(parsedTargetObj.hostname)) {
    console.warn('[desktop-auction] rejected non-Copart target URL', summarizeTargetUrl(parsedUrl));
    return false;
  }

  let parsedNavigateAfterLoadUrl = null;
  if (typeof navigateAfterLoadUrl === 'string' && navigateAfterLoadUrl) {
    try {
      const parsedNavigationUrl = new URL(navigateAfterLoadUrl);
      if (
        parsedNavigationUrl.protocol !== 'https:' ||
        !isAllowedCopartHost(parsedNavigationUrl.hostname)
      ) {
        throw new Error('non-Copart navigation URL');
      }
      parsedNavigateAfterLoadUrl = parsedNavigationUrl.toString();
    } catch {
      console.warn('[desktop-auction] invalid post-dashboard navigation URL', {
        navigateAfterLoadUrl: String(navigateAfterLoadUrl),
      });
      return false;
    }
  }

  if (activeAuctionWindow && !activeAuctionWindow.isDestroyed()) {
    activeAuctionWindow.focus();
    return true;
  }

  const flowId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  console.info(`[desktop-auction ${flowId}] creating auction window`, {
    ...summarizeTargetUrl(parsedUrl),
    hasCookieHeader: Boolean(cookieHeader),
    focusAuctionLayout: Boolean(focusAuctionLayout),
  });

  activeAuctionWindow = new BrowserWindow({
    width: 1220,
    height: 920,
    minWidth: 980,
    minHeight: 720,
    title: 'JXBidding Live Auction',
    backgroundColor: '#0f1115',
    icon: path.join(__dirname, '..', 'assets', 'notification-icon.ico'),
    show: false,
    parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'auction-preload.js'),
      partition: `auction-${flowId}`,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      // For proper Copart behavior without our Node proxy
      webSecurity: true,
    },
  });

  let browserReadyToShow = false;
  let focusLayoutPrepared = !focusAuctionLayout;
  let auctionWindowShown = false;

  const tryShowAuctionWindow = (reason) => {
    if (
      auctionWindowShown ||
      !browserReadyToShow ||
      !focusLayoutPrepared ||
      !activeAuctionWindow ||
      activeAuctionWindow.isDestroyed()
    ) {
      return;
    }

    auctionWindowShown = true;
    console.info(`[desktop-auction ${flowId}] showing auction window`, { reason });
    activeAuctionWindow.show();
  };

  activeAuctionWindow.once('ready-to-show', () => {
    console.info(`[desktop-auction ${flowId}] ready-to-show`);
    browserReadyToShow = true;
    tryShowAuctionWindow('ready-to-show');
  });

  activeAuctionWindow.on('closed', () => {
    activeAuctionWindow = null;
  });

  // Seed auction cookies before loading the target page.
  const parsedRoot = new URL(parsedUrl);
  const defaultSession = activeAuctionWindow.webContents.session;
  activeAuctionWindow.webContents.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  );

  activeAuctionWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedUrl) => {
      console.warn(`[desktop-auction ${flowId}] did-fail-load`, {
        errorCode,
        errorDescription,
        validatedUrl,
      });
    },
  );

  activeAuctionWindow.webContents.on('dom-ready', () => {
    if (!focusAuctionLayout) {
      focusLayoutPrepared = true;
      tryShowAuctionWindow('dom-ready');
      return;
    }

    void activeAuctionWindow.webContents
      .executeJavaScript(COPART_FOCUS_LAYOUT_BOOTSTRAP, true)
      .catch((error) => {
        console.warn(
          `[desktop-auction ${flowId}] failed to prepare focus layout before first paint: ${error?.message || error}`,
        );
      })
      .finally(() => {
        focusLayoutPrepared = true;
        tryShowAuctionWindow('focus-layout-prepared');
      });
  });

  activeAuctionWindow.webContents.on('did-finish-load', () => {
    if (focusAuctionLayout) {
      void activeAuctionWindow.webContents
        .executeJavaScript(COPART_FOCUS_LAYOUT_BOOTSTRAP, true)
        .catch((error) => {
          console.warn(
            `[desktop-auction ${flowId}] failed to apply focus layout script: ${error?.message || error}`,
          );
        });
    }

    console.info(`[desktop-auction ${flowId}] did-finish-load`, {
      url: activeAuctionWindow.webContents.getURL(),
    });
  });

  activeAuctionWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedAuctionUrl(url)) {
      console.info(`[desktop-auction ${flowId}] allowing in-app popup`, {
        ...summarizeTargetUrl(url),
      });
      return { action: 'allow' };
    }

    openExternalSafe(url);
    return { action: 'deny' };
  });

  activeAuctionWindow.webContents.on('will-navigate', (event, url) => {
    if (isAllowedAuctionUrl(url)) {
      return;
    }

    event.preventDefault();
    openExternalSafe(url);
  });

  // Keep a local listener to handle join requests from this specific window instance
  const joinRequestHandler = (event, message) => {
    if (
      !activeAuctionWindow ||
      event.sender !== activeAuctionWindow.webContents ||
      typeof message !== 'string'
    ) {
      return;
    }

    const match = /^JOINAUCTION__(.+?)_(.+)$/.exec(message);
    if (!match) {
      console.warn(`[desktop-auction ${flowId}] ignored malformed join request`);
      return;
    }

    const [, auctionId, lane] = match;
    void activeAuctionWindow.webContents
      .executeJavaScript(
        `window.__JXB_TRIGGER_COPART_JOIN__?.(${JSON.stringify(auctionId)}, ${JSON.stringify(lane)})`,
        true,
      )
      .then((joined) => {
        console.info(`[desktop-auction ${flowId}] join request handled`, {
          auctionId,
          lane,
          joined: Boolean(joined),
        });
      })
      .catch((error) => {
        console.warn(
          `[desktop-auction ${flowId}] failed to handle join request:`,
          error?.message || error,
        );
      });
  };

  ipcMain.on('auction:join-request', joinRequestHandler);

  const bidConfirmedHandler = (event, payload) => {
    if (
      !activeAuctionWindow ||
      event.sender !== activeAuctionWindow.webContents ||
      !payload ||
      typeof payload.lotNumber !== 'string' ||
      !/^\d{6,}$/.test(payload.lotNumber) ||
      typeof payload.amount !== 'number' ||
      !Number.isFinite(payload.amount) ||
      payload.amount <= 0
    ) {
      return;
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('auction:bid-confirmed', {
        lotNumber: payload.lotNumber,
        amount: payload.amount,
        currentUrl: typeof payload.currentUrl === 'string' ? payload.currentUrl : parsedUrl,
      });
    }
  };

  ipcMain.on('auction:bid-confirmed', bidConfirmedHandler);

  activeAuctionWindow.on('closed', () => {
    ipcMain.removeListener('auction:join-request', joinRequestHandler);
    ipcMain.removeListener('auction:bid-confirmed', bidConfirmedHandler);
  });

  (async () => {
    try {
      // The Ready action obtains this authenticated set through Browserless after
      // Copart has completed the dashboard-to-G2 handoff and saved it server-side.
      const appliedSessionCookies = await applyAuctionWindowCookies(
        defaultSession,
        parsedRoot,
        cookies,
        cookieHeader,
        flowId,
      );
      console.info(`[desktop-auction ${flowId}] applied Copart cookie names`, {
        count: appliedSessionCookies.length,
        cookies: appliedSessionCookies.map((cookie) => `${cookie.domain}:${cookie.name}`),
      });
    } catch (error) {
      console.warn(`[desktop-auction ${flowId}] cookie setup failed:`, error?.message || error);
    } finally {
      console.info(`[desktop-auction ${flowId}] loading dashboard URL: ${parsedUrl}`);
      if (activeAuctionWindow && !activeAuctionWindow.isDestroyed()) {
        await activeAuctionWindow.loadURL(parsedUrl).catch(() => undefined);
      }
      if (parsedNavigateAfterLoadUrl && activeAuctionWindow && !activeAuctionWindow.isDestroyed()) {
        console.info(
          `[desktop-auction ${flowId}] loading selected auction URL: ${parsedNavigateAfterLoadUrl}`,
        );
        await activeAuctionWindow.loadURL(parsedNavigateAfterLoadUrl).catch(() => undefined);
      }
    }
  })();

  return true;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1100,
    minHeight: 720,
    title: 'JXBidding',
    backgroundColor: '#f7f5ef',
    icon: path.join(__dirname, '..', 'assets', 'notification-icon.ico'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedNavigation(url)) {
      return { action: 'allow' };
    }

    openExternalSafe(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isAllowedNavigation(url)) {
      return;
    }

    event.preventDefault();
    openExternalSafe(url);
  });

  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedUrl) => {
      if (validatedUrl && !isAllowedNavigation(validatedUrl)) {
        return;
      }

      const offlinePath = path.join(__dirname, 'offline.html');
      mainWindow
        .loadFile(offlinePath, {
          query: {
            errorCode: String(errorCode),
            errorDescription,
            appUrl: APP_URL,
          },
        })
        .catch(() => undefined);
    },
  );

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      if (tray) {
        tray.setToolTip('JXBidding - Running in background');
      }
    }
  });

  mainWindow.loadURL(APP_URL).catch(() => undefined);
}

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Reload JXBidding',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.loadURL(APP_URL),
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check for Updates',
          click: () => autoUpdater.checkForUpdatesAndNotify(),
        },
        {
          label: 'About JXBidding',
          click: () => showAboutDialog(),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function showAboutDialog() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    const { dialog } = require('electron');
    dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'About JXBidding',
      message: 'JXBidding Desktop',
      detail: `Version ${app.getVersion()}\n${APP_URL}\n\nElectron ${process.versions.electron}\nNode ${process.versions.node}`,
      buttons: ['OK'],
    });
  }
}

function createTray() {
  ensureIcons();
  const iconBase = path.join(__dirname, '..', 'assets', 'tray-icon');
  const iconPath = process.platform === 'win32' ? `${iconBase}.ico` : `${iconBase}.png`;
  let trayIcon;

  try {
    trayIcon = nativeImage.createFromPath(iconPath);
    // ensure a sensible size for the tray
    trayIcon = trayIcon.resize({ width: 16, height: 16 });
  } catch (err) {
    console.warn('createTray: failed to load icon', err?.message || err);
    trayIcon = nativeImage.createEmpty();
  }

  tray = new Tray(trayIcon);
  tray.setToolTip('JXBidding');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show JXBidding',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'Open Auction Window',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadURL(resolveAppUrl('/live-bidding') || APP_URL);
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Check for Updates',
      click: () => autoUpdater.checkForUpdatesAndNotify(),
    },
    { type: 'separator' },
    {
      label: 'Quit JXBidding',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);

  tray.on('double-click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    console.log('Checking for updates...');
  });

  autoUpdater.on('update-available', (info) => {
    console.log('Update available:', info.version);
    showNotification('Update Available', `Version ${info.version} is downloading...`);
  });

  autoUpdater.on('update-not-available', (info) => {
    console.log('No update available:', info.version);
  });

  autoUpdater.on('error', (err) => {
    console.error('Auto-updater error:', err);
  });

  autoUpdater.on('download-progress', (progressObj) => {
    let logMessage = `Download speed: ${progressObj.bytesPerSecond}`;
    logMessage += ` - Downloaded ${progressObj.percent}%`;
    logMessage += ` (${progressObj.transferred}/${progressObj.total})`;
    console.log(logMessage);
  });

  autoUpdater.on('update-downloaded', (info) => {
    console.log('Update downloaded:', info.version);
    showNotification('Update Ready', 'A new version has been downloaded. Restart to apply.');

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('app:update-downloaded', info);
    }
  });

  autoUpdater.checkForUpdatesAndNotify().catch((err) => {
    console.error('Auto-updater check failed:', err);
  });
}

function showNotification(title, body) {
  if (Notification.isSupported()) {
    const notification = new Notification({
      title,
      body,
      icon: path.join(__dirname, '..', 'assets', 'notification-icon.png'),
      silent: false,
    });
    notification.show();
  }
}

function handleDeepLink(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'jxbidding:') {
      const path = parsed.pathname;
      const search = parsed.search;
      const fullPath = path + search;

      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isVisible()) {
          mainWindow.focus();
        } else {
          mainWindow.show();
        }

        const targetUrl = resolveAppUrl(fullPath);
        if (targetUrl && isAllowedNavigation(targetUrl)) {
          mainWindow.loadURL(targetUrl);
        }
      }
    }
  } catch (err) {
    console.error('Failed to handle deep link:', err);
  }
}

function registerDeepLinkProtocol() {
  if (process.platform === 'win32') {
    app.setAsDefaultProtocolClient('jxbidding', process.execPath, ['--']);
  }
}

// `registerSchemesAsPrivileged` must be called before `app` is ready.
protocol.registerSchemesAsPrivileged([
  { scheme: 'jxbidding', privileges: { standard: true, secure: true } },
]);

ipcMain.handle('app:get-metadata', (event) => {
  if (!isMainWindowSender(event)) {
    return null;
  }
  return {
    name: app.getName(),
    version: app.getVersion(),
    appUrl: APP_URL,
  };
});

ipcMain.handle('app:reload', (event) => {
  if (!isMainWindowSender(event)) {
    return;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    void mainWindow.loadURL(APP_URL);
  }
});

ipcMain.handle('app:open-auction-window', (event, payload) => {
  if (!isMainWindowSender(event)) {
    return { opened: false };
  }
  const validPayload = payload && typeof payload.targetUrl === 'string';
  const opened = Boolean(validPayload && createAuctionWindow(payload));

  console.info('[desktop-main] app:open-auction-window', {
    opened,
    hasCookieHeader: Boolean(payload?.cookieHeader),
    focusAuctionLayout: Boolean(payload?.focusAuctionLayout),
    hasPostDashboardNavigation: Boolean(payload?.navigateAfterLoadUrl),
    ...summarizeTargetUrl(payload?.targetUrl || ''),
  });

  return { opened };
});

ipcMain.handle('app:check-for-updates', (event) => {
  if (!isMainWindowSender(event)) {
    return null;
  }
  return autoUpdater.checkForUpdatesAndNotify();
});

ipcMain.handle('app:install-update', (event) => {
  if (!isMainWindowSender(event)) {
    return;
  }
  autoUpdater.quitAndInstall();
});

ipcMain.handle('app:show-notification', (event, { title, body }) => {
  if (!isMainWindowSender(event)) {
    return { success: false };
  }
  showNotification(title, body);
  return { success: true };
});

app.whenReady().then(() => {
  registerDeepLinkProtocol();
  buildMenu();
  createMainWindow();
  createTray();
  setupAutoUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    if (!isQuitting) {
      return;
    }
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('second-instance', (_event, commandLine) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();

    const url = commandLine.find((arg) => arg.startsWith('jxbidding://'));
    if (url) {
      handleDeepLink(url);
    }
  }
});

if (process.platform === 'win32') {
  const gotTheLock = app.requestSingleInstanceLock();
  if (!gotTheLock) {
    app.quit();
  }
}

app.on('open-url', (event, url) => {
  event.preventDefault();
  handleDeepLink(url);
});
