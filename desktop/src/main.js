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

function createAuctionWindow({ targetUrl, cookieHeader }) {
  // Let it open Copart directly without checking if it's the "allowedOrigin" (which is JXBidding)
  // because this explicit window is fundamentally designed to hold Copart!
  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl).toString();
  } catch {
    return false;
  }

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
    auctionWindow.show();
  });

  // Inject session cookies dynamically directly from our backend proxy into the Native Copart
  // partition before hitting URL.
  const parsedRoot = new URL(parsedUrl);
  if (cookieHeader) {
    const defaultSession = auctionWindow.webContents.session;
    const cookies = cookieHeader.split(';').map((c) => c.trim().split('='));
    for (const [key, ...valueChunks] of cookies) {
      const value = valueChunks.join('=');
      if (key && value) {
        defaultSession.cookies
          .set({
            url: parsedRoot.origin,
            name: key,
            value: value,
            domain: `.${parsedRoot.hostname.replace('www.', '')}`,
          })
          .catch(console.error);
      }
    }
  }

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

  auctionWindow.loadURL(parsedUrl).catch(() => undefined);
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

ipcMain.handle('app:open-auction-window', (_event, payload) => ({
  opened: payload && typeof payload.targetUrl === 'string' && createAuctionWindow(payload),
}));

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
