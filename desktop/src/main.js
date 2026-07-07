'use strict';

const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const DEFAULT_APP_URL = 'https://j-xbidding.vercel.app';
const APP_URL = process.env.JXBIDDING_DESKTOP_URL || DEFAULT_APP_URL;
const allowedOrigin = new URL(APP_URL).origin;

let mainWindow;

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

function createAuctionWindow(targetUrl) {
  const resolvedUrl = resolveAppUrl(targetUrl);

  if (!resolvedUrl || !isAllowedNavigation(resolvedUrl)) {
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
    },
  });

  auctionWindow.once('ready-to-show', () => {
    auctionWindow.show();
  });

  auctionWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedNavigation(url)) {
      return { action: 'allow' };
    }

    void shell.openExternal(url);
    return { action: 'deny' };
  });

  auctionWindow.webContents.on('will-navigate', (event, url) => {
    if (isAllowedNavigation(url)) {
      return;
    }

    event.preventDefault();
    void shell.openExternal(url);
  });

  auctionWindow.loadURL(resolvedUrl).catch(() => undefined);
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
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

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

ipcMain.handle('app:open-auction-window', (_event, targetUrl) => ({
  opened: typeof targetUrl === 'string' && createAuctionWindow(targetUrl),
}));

app.whenReady().then(() => {
  buildMenu();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
