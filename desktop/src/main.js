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

    function applyFocusLayout() {
      if (!document.head) {
        return;
      }

      if (!document.getElementById(STYLE_ID)) {
        var style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = [
          'html, body { width: 100% !important; min-height: 100% !important; overflow-x: hidden !important; }',
          'body ' + HIDDEN_SELECTOR + ' { display: none !important; }',
          'body #root, body #app, body main, body [role="main"], body .auction-app, body .auction-dashboard, body .main-content, body .content-wrapper {',
          '  width: 100% !important; max-width: none !important; margin: 0 !important; padding-left: 0 !important; padding-right: 0 !important;',
          '}'
        ].join('\\n');
        document.head.appendChild(style);
      }

      document.querySelectorAll(HIDDEN_SELECTOR).forEach(function(node) {
        if (node instanceof HTMLElement) {
          node.style.setProperty('display', 'none', 'important');
        }
      });
    }

    applyFocusLayout();
    document.addEventListener('DOMContentLoaded', applyFocusLayout);
    window.addEventListener('load', applyFocusLayout);

    var observer = new MutationObserver(function() {
      applyFocusLayout();
    });

    if (document.documentElement) {
      observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'style']
      });
    }

    return true;
  })();
`;

function parseCookieHeader(cookieHeader) {
  return cookieHeader
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const separatorIndex = entry.indexOf('=');

      if (separatorIndex <= 0) {
        return null;
      }

      const name = entry.slice(0, separatorIndex).trim();
      const value = entry.slice(separatorIndex + 1).trim();

      if (!name || !value) {
        return null;
      }

      return { name, value };
    })
    .filter(Boolean);
}

async function applyAuctionWindowCookies(session, parsedRoot, cookieHeader, flowId = 'unknown') {
  if (!cookieHeader) {
    console.info(`[desktop-auction ${flowId}] no cookie header provided`);
    return;
  }

  const cookieDomain = `.${parsedRoot.hostname.replace('www.', '')}`;
  const incomingCookies = parseCookieHeader(cookieHeader);

  if (incomingCookies.length === 0) {
    console.info(`[desktop-auction ${flowId}] cookie header parsed with zero cookies`);
    return;
  }

  console.info(`[desktop-auction ${flowId}] applying cookies`, {
    count: incomingCookies.length,
    host: parsedRoot.host,
  });

  let existingCookies = [];

  try {
    existingCookies = await session.cookies.get({ url: parsedRoot.origin });
  } catch (error) {
    console.warn('Failed to inspect existing auction cookies:', error?.message || error);
  }

  const existingByName = new Map(existingCookies.map((cookie) => [cookie.name, cookie]));

  await Promise.all(
    incomingCookies.map(async ({ name, value }) => {
      const existing = existingByName.get(name);

      try {
        await session.cookies.set({
          url: parsedRoot.origin,
          name,
          value,
          domain: existing?.domain || cookieDomain,
          path: existing?.path || '/',
          httpOnly: Boolean(existing?.httpOnly),
          secure: existing?.secure ?? parsedRoot.protocol === 'https:',
          sameSite: existing?.sameSite,
          ...(typeof existing?.expirationDate === 'number'
            ? { expirationDate: existing.expirationDate }
            : {}),
        });
      } catch (error) {
        const message = error?.message || String(error);

        if (/EXCLUDE_OVERWRITE_HTTP_ONLY|HttpOnly/i.test(message)) {
          // Keep existing protected cookie and continue with others.
          return;
        }

        console.warn(`Failed to seed auction cookie ${name}: ${message}`);
      }
    }),
  );

  console.info(`[desktop-auction ${flowId}] cookie apply completed`);
}

function createAuctionWindow({ targetUrl, cookieHeader, focusAuctionLayout }) {
  // Let it open Copart directly without checking if it's the "allowedOrigin" (which is JXBidding)
  // because this explicit window is fundamentally designed to hold Copart!
  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl).toString();
  } catch {
    console.warn('[desktop-auction] invalid target URL payload', {
      targetUrl: String(targetUrl || ''),
    });
    return false;
  }

  const flowId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  console.info(`[desktop-auction ${flowId}] creating auction window`, {
    ...summarizeTargetUrl(parsedUrl),
    hasCookieHeader: Boolean(cookieHeader),
    focusAuctionLayout: Boolean(focusAuctionLayout),
  });

  const auctionWindow = new BrowserWindow({
    width: 1220,
    height: 920,
    minWidth: 980,
    minHeight: 720,
    title: 'JXBidding Live Auction',
    backgroundColor: '#0f1115',
    show: false,
    parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      // For proper Copart behavior without our Node proxy
      webSecurity: true,
    },
  });

  auctionWindow.once('ready-to-show', () => {
    console.info(`[desktop-auction ${flowId}] ready-to-show`);
    auctionWindow.show();
  });

  // Seed auction cookies before loading the target page.
  const parsedRoot = new URL(parsedUrl);
  const defaultSession = auctionWindow.webContents.session;

  auctionWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedUrl) => {
      console.warn(`[desktop-auction ${flowId}] did-fail-load`, {
        errorCode,
        errorDescription,
        validatedUrl,
      });
    },
  );

  auctionWindow.webContents.on('did-finish-load', () => {
    if (focusAuctionLayout) {
      void auctionWindow.webContents
        .executeJavaScript(COPART_FOCUS_LAYOUT_SCRIPT, true)
        .catch((error) => {
          console.warn(
            `[desktop-auction ${flowId}] failed to apply focus layout script: ${error?.message || error}`,
          );
        });
    }

    console.info(`[desktop-auction ${flowId}] did-finish-load`, {
      url: auctionWindow.webContents.getURL(),
    });
  });

  auctionWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Avoid accidentally breaking out.
    // For specific Copart things, we may want to allow inside the same frame window.
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  auctionWindow.webContents.on('will-navigate', (event, url) => {
    const isCopart = url.includes('copart.com') || url.includes('hcaptcha.com');
    if (isCopart) {
      return;
    }

    event.preventDefault();
    void shell.openExternal(url);
  });

  void applyAuctionWindowCookies(defaultSession, parsedRoot, cookieHeader, flowId)
    .catch((error) => {
      console.warn(`[desktop-auction ${flowId}] cookie seeding failed:`, error?.message || error);
    })
    .finally(() => {
      console.info(`[desktop-auction ${flowId}] loading URL`);
      auctionWindow.loadURL(parsedUrl).catch(() => undefined);
    });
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

    void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isAllowedNavigation(url)) {
      return;
    }

    event.preventDefault();
    void shell.openExternal(url);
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
          createAuctionWindow('/auctions/live');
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

ipcMain.handle('app:get-metadata', () => ({
  name: app.getName(),
  version: app.getVersion(),
  appUrl: APP_URL,
}));

ipcMain.handle('app:reload', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    void mainWindow.loadURL(APP_URL);
  }
});

ipcMain.handle('app:open-auction-window', (_event, payload) => {
  const validPayload = payload && typeof payload.targetUrl === 'string';
  const opened = Boolean(validPayload && createAuctionWindow(payload));

  console.info('[desktop-main] app:open-auction-window', {
    opened,
    hasCookieHeader: Boolean(payload?.cookieHeader),
    focusAuctionLayout: Boolean(payload?.focusAuctionLayout),
    ...summarizeTargetUrl(payload?.targetUrl || ''),
  });

  return { opened };
});

ipcMain.handle('app:check-for-updates', () => autoUpdater.checkForUpdatesAndNotify());

ipcMain.handle('app:install-update', () => {
  autoUpdater.quitAndInstall();
});

ipcMain.handle('app:show-notification', (_event, { title, body }) => {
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
