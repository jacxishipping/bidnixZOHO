'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const APP_URL = 'https://bidnix.io';
const MAIN_JS = require.resolve('../src/main');

const flush = () => new Promise((resolve) => setImmediate(resolve));

function createElectronMock() {
  const state = {
    windows: [],
    ipcHandlers: new Map(),
    ipcListeners: new Map(),
    appListeners: new Map(),
    externalOpened: [],
    notifications: [],
    menuTemplates: [],
    trayMenus: [],
    privilegedSchemes: [],
    protocolHandlers: [],
    dialogs: [],
    quitCalled: false,
  };

  class FakeWebContents {
    constructor(win) {
      this.win = win;
      this.listeners = new Map();
      this.windowOpenHandler = null;
      this.userAgent = null;
      this.sent = [];
      this.executedScripts = [];
      this.cookieSets = [];
      this.session = {
        partition: `partition-${win.id}`,
        cookies: {
          set: async (details) => {
            this.cookieSets.push(details);
          },
          get: async () => [],
        },
        clearStorageData: async () => {},
      };
    }

    on(type, handler) {
      const handlers = this.listeners.get(type) || [];
      handlers.push(handler);
      this.listeners.set(type, handlers);
    }

    emit(type, ...args) {
      return (this.listeners.get(type) || []).map((handler) => handler(...args));
    }

    setWindowOpenHandler(handler) {
      this.windowOpenHandler = handler;
    }

    setUserAgent(userAgent) {
      this.userAgent = userAgent;
    }

    send(channel, payload) {
      this.sent.push({ channel, payload });
    }

    executeJavaScript(script) {
      this.executedScripts.push(script);
      return Promise.resolve(true);
    }

    getURL() {
      return this.win.loadedUrls.at(-1) || '';
    }

    openDevTools() {}
  }

  class FakeBrowserWindow {
    static instances = state.windows;

    constructor(options = {}) {
      this.options = options;
      this.id = state.windows.length + 1;
      this.destroyed = false;
      this.visible = false;
      this.listeners = new Map();
      this.onceListeners = new Map();
      this.loadedUrls = [];
      this.loadedFiles = [];
      this.webContents = new FakeWebContents(this);
      state.windows.push(this);
    }

    static getAllWindows() {
      return state.windows.filter((win) => !win.destroyed);
    }

    on(type, handler) {
      const handlers = this.listeners.get(type) || [];
      handlers.push(handler);
      this.listeners.set(type, handlers);
    }

    once(type, handler) {
      const handlers = this.onceListeners.get(type) || [];
      handlers.push(handler);
      this.onceListeners.set(type, handlers);
    }

    emit(type, ...args) {
      return (this.listeners.get(type) || []).map((handler) => handler(...args));
    }

    emitOnce(type, ...args) {
      const handlers = this.onceListeners.get(type) || [];
      this.onceListeners.delete(type);
      return handlers.map((handler) => handler(...args));
    }

    loadURL(url) {
      this.loadedUrls.push(url);
      return Promise.resolve();
    }

    loadFile(file, options) {
      this.loadedFiles.push({ file, options });
      return Promise.resolve();
    }

    isDestroyed() {
      return this.destroyed;
    }

    isVisible() {
      return this.visible;
    }

    show() {
      this.visible = true;
    }

    hide() {
      this.visible = false;
    }

    focus() {
      this.focused = true;
    }

    isMinimized() {
      return false;
    }

    restore() {
      this.restored = true;
    }

    destroy() {
      this.destroyed = true;
    }

    setTitle() {}
  }

  class FakeNotification {
    static isSupported() {
      return true;
    }

    constructor(options) {
      this.options = options;
      this.shown = false;
      state.notifications.push(this);
    }

    show() {
      this.shown = true;
    }
  }

  class FakeTray {
    constructor(icon) {
      this.icon = icon;
      this.tooltip = null;
    }

    setToolTip(value) {
      this.tooltip = value;
    }

    setContextMenu(menu) {
      this.menu = menu;
    }

    on() {}
  }

  const app = {
    isPackaged: true,
    whenReady: () => Promise.resolve(),
    on: (type, handler) => {
      const handlers = state.appListeners.get(type) || [];
      handlers.push(handler);
      state.appListeners.set(type, handlers);
    },
    emit: (type, ...args) => (state.appListeners.get(type) || []).map((h) => h(...args)),
    getName: () => 'JXBidding',
    getVersion: () => '0.1.0',
    quit: () => {
      state.quitCalled = true;
    },
    requestSingleInstanceLock: () => true,
    setAsDefaultProtocolClient: () => true,
    isDefaultProtocolClient: () => false,
    setPath: () => {},
    getPath: () => process.cwd(),
    setAppUserModelId: () => {},
  };

  const ipcMain = {
    handle: (channel, handler) => state.ipcHandlers.set(channel, handler),
    on: (channel, handler) => {
      const handlers = state.ipcListeners.get(channel) || [];
      handlers.push(handler);
      state.ipcListeners.set(channel, handlers);
    },
    removeListener: (channel, handler) => {
      const handlers = (state.ipcListeners.get(channel) || []).filter((h) => h !== handler);
      state.ipcListeners.set(channel, handlers);
    },
    emit: (channel, ...args) => (state.ipcListeners.get(channel) || []).map((h) => h(...args)),
  };

  const autoUpdater = {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    listeners: new Map(),
    on: (type, handler) => autoUpdater.listeners.set(type, handler),
    checkForUpdatesAndNotify: () => Promise.resolve(),
    quitAndInstall: () => {
      state.updateInstalled = true;
    },
  };

  const electron = {
    app,
    BrowserWindow: FakeBrowserWindow,
    Menu: {
      buildFromTemplate: (template) => {
        state.menuTemplates.push(template);
        return { template };
      },
      setApplicationMenu: (menu) => {
        state.applicationMenu = menu;
      },
    },
    shell: {
      openExternal: (url) => {
        state.externalOpened.push(url);
      },
    },
    ipcMain,
    Tray: FakeTray,
    nativeImage: {
      createFromPath: () => ({ resize: () => ({ resized: true }) }),
      createEmpty: () => ({}),
      createFromDataURL: () => ({ toPNG: () => Buffer.from('png') }),
    },
    Notification: FakeNotification,
    protocol: {
      registerSchemesAsPrivileged: (schemes) => state.privilegedSchemes.push(...schemes),
      handle: (scheme, handler) => state.protocolHandlers.push({ scheme, handler }),
    },
    dialog: {
      showMessageBox: (...args) => state.dialogs.push(args),
    },
  };

  return { electron, autoUpdater, state };
}

function loadMain() {
  const { electron, autoUpdater, state } = createElectronMock();
  const originalLoad = Module._load;
  Module._load = function (request) {
    if (request === 'electron') {
      return electron;
    }
    if (request === 'electron-updater') {
      return { autoUpdater };
    }
    if (request === 'dotenv') {
      return { config: () => ({ parsed: {} }) };
    }
    return originalLoad.apply(this, arguments);
  };

  const originalUrl = process.env.JXBIDDING_DESKTOP_URL;
  process.env.JXBIDDING_DESKTOP_URL = APP_URL;
  delete require.cache[MAIN_JS];
  const logs = [];
  const originalConsole = { log: console.log, info: console.info, warn: console.warn };
  const capture =
    (level) =>
    (...args) =>
      logs.push({ level, args });
  console.log = capture('log');
  console.info = capture('info');
  console.warn = capture('warn');

  try {
    require('../src/main');
  } finally {
    Module._load = originalLoad;
    delete require.cache[MAIN_JS];
    console.log = originalConsole.log;
    console.info = originalConsole.info;
    console.warn = originalConsole.warn;
    if (originalUrl === undefined) {
      delete process.env.JXBIDDING_DESKTOP_URL;
    } else {
      process.env.JXBIDDING_DESKTOP_URL = originalUrl;
    }
  }

  return { ...electron, autoUpdater, state, logs };
}

async function loadMainReady() {
  const context = loadMain();
  await flush();
  return context;
}

test('creates the main window with hardened web preferences', async () => {
  const { state } = await loadMainReady();

  assert.equal(state.windows.length, 1);
  const mainWindow = state.windows[0];
  const prefs = mainWindow.options.webPreferences;

  assert.equal(prefs.contextIsolation, true);
  assert.equal(prefs.nodeIntegration, false);
  assert.equal(prefs.sandbox, true);
  assert.equal(prefs.webviewTag, false);
  assert.equal(path.basename(prefs.preload), 'preload.js');
  assert.deepEqual(mainWindow.loadedUrls, [APP_URL]);
  assert.deepEqual(
    state.privilegedSchemes.map((entry) => entry.scheme),
    ['jxbidding'],
  );
});

test('main window shows itself once it is ready to show', async () => {
  const { state } = await loadMainReady();
  const mainWindow = state.windows[0];

  assert.equal(mainWindow.visible, false);
  mainWindow.emitOnce('ready-to-show');
  assert.equal(mainWindow.visible, true);
});

test('main window allows same-origin popups and sends everything else to the browser', async () => {
  const { state } = await loadMainReady();
  const mainWindow = state.windows[0];
  const openHandler = mainWindow.webContents.windowOpenHandler;

  assert.deepEqual(openHandler({ url: `${APP_URL}/live-bidding` }), { action: 'allow' });

  assert.deepEqual(openHandler({ url: 'https://evil.example/phish' }), { action: 'deny' });
  assert.deepEqual(state.externalOpened, ['https://evil.example/phish']);

  assert.deepEqual(openHandler({ url: 'javascript:alert(1)' }), { action: 'deny' });
  assert.deepEqual(state.externalOpened, ['https://evil.example/phish']);
});

test('main window blocks navigation away from the app origin', async () => {
  const { state } = await loadMainReady();
  const mainWindow = state.windows[0];

  let prevented = false;
  mainWindow.webContents.emit(
    'will-navigate',
    { preventDefault: () => (prevented = true) },
    'https://evil.example/',
  );
  assert.equal(prevented, true);
  assert.deepEqual(state.externalOpened, ['https://evil.example/']);

  prevented = false;
  mainWindow.webContents.emit(
    'will-navigate',
    { preventDefault: () => (prevented = true) },
    `${APP_URL}/bids`,
  );
  assert.equal(prevented, false);
});

test('main window falls back to the offline page when the app fails to load', async () => {
  const { state } = await loadMainReady();
  const mainWindow = state.windows[0];

  mainWindow.webContents.emit('did-fail-load', {}, -105, 'ERR_NAME_NOT_RESOLVED', APP_URL);
  assert.equal(mainWindow.loadedFiles.length, 1);
  assert.equal(path.basename(mainWindow.loadedFiles[0].file), 'offline.html');
  assert.equal(mainWindow.loadedFiles[0].options.query.appUrl, APP_URL);
});

test('ipc handlers reject senders that are not the main window', async () => {
  const { state } = await loadMainReady();
  const foreign = { sender: { id: 'other' } };

  assert.equal(await state.ipcHandlers.get('app:get-metadata')(foreign), null);
  assert.equal(await state.ipcHandlers.get('app:reload')(foreign), undefined);
  assert.deepEqual(await state.ipcHandlers.get('app:open-auction-window')(foreign, {}), {
    opened: false,
  });
  assert.equal(await state.ipcHandlers.get('app:check-for-updates')(foreign), null);
  assert.equal(await state.ipcHandlers.get('app:install-update')(foreign), undefined);
  assert.deepEqual(await state.ipcHandlers.get('app:show-notification')(foreign, {}), {
    success: false,
  });
  assert.equal(state.windows.length, 1);
  assert.equal(state.notifications.length, 0);
});

test('ipc handlers act for the main window sender', async () => {
  const { state } = await loadMainReady();
  const mainWindow = state.windows[0];
  const event = { sender: mainWindow.webContents };

  assert.deepEqual(await state.ipcHandlers.get('app:get-metadata')(event), {
    name: 'JXBidding',
    version: '0.1.0',
    appUrl: APP_URL,
  });

  mainWindow.loadedUrls.length = 0;
  await state.ipcHandlers.get('app:reload')(event);
  assert.deepEqual(mainWindow.loadedUrls, [APP_URL]);

  assert.deepEqual(
    await state.ipcHandlers.get('app:show-notification')(event, { title: 'Hi', body: 'There' }),
    { success: true },
  );
  assert.equal(state.notifications.length, 1);
  assert.equal(state.notifications[0].shown, true);
  assert.equal(state.notifications[0].options.title, 'Hi');

  await state.ipcHandlers.get('app:install-update')(event);
  assert.equal(state.updateInstalled, true);
});

test('open-auction-window rejects non-Copart and malformed targets', async () => {
  const { state } = await loadMainReady();
  const event = { sender: state.windows[0].webContents };

  const handler = state.ipcHandlers.get('app:open-auction-window');
  assert.deepEqual(await handler(event, { targetUrl: 'https://evil.example/lot/1' }), {
    opened: false,
  });
  assert.deepEqual(await handler(event, { targetUrl: 'http://www.copart.com/lot/1' }), {
    opened: false,
  });
  assert.deepEqual(await handler(event, { targetUrl: 'not a url' }), { opened: false });
  assert.deepEqual(await handler(event, undefined), { opened: false });
  assert.equal(state.windows.length, 1);
});

test('open-auction-window creates a hardened Copart window and loads the target', async () => {
  const { state } = await loadMainReady();
  const event = { sender: state.windows[0].webContents };
  const handler = state.ipcHandlers.get('app:open-auction-window');

  const result = await handler(event, {
    targetUrl: 'https://www.copart.com/lot/123456',
    cookies: [{ name: 'CopartAuth', value: 'secret', domain: '.copart.com' }],
    focusAuctionLayout: false,
  });
  assert.deepEqual(result, { opened: true });
  assert.equal(state.windows.length, 2);

  const auctionWindow = state.windows[1];
  const prefs = auctionWindow.options.webPreferences;
  assert.equal(prefs.contextIsolation, true);
  assert.equal(prefs.nodeIntegration, false);
  assert.equal(prefs.sandbox, true);
  assert.equal(prefs.webviewTag, false);
  assert.equal(prefs.webSecurity, true);
  assert.equal(path.basename(prefs.preload), 'auction-preload.js');
  assert.match(prefs.partition, /^auction-/);
  assert.equal(auctionWindow.options.parent, state.windows[0]);

  await flush();
  assert.deepEqual(auctionWindow.loadedUrls, ['https://www.copart.com/lot/123456']);
  assert.equal(auctionWindow.webContents.cookieSets.length, 1);
  assert.equal(auctionWindow.webContents.cookieSets[0].name, 'CopartAuth');

  // A second request focuses the existing window instead of opening another one.
  assert.deepEqual(await handler(event, { targetUrl: 'https://www.copart.com/lot/999' }), {
    opened: true,
  });
  assert.equal(state.windows.length, 2);
  assert.equal(auctionWindow.focused, true);
});

test('open-auction-window rejects a non-Copart post-dashboard navigation', async () => {
  const { state } = await loadMainReady();
  const event = { sender: state.windows[0].webContents };
  const handler = state.ipcHandlers.get('app:open-auction-window');

  assert.deepEqual(
    await handler(event, {
      targetUrl: 'https://www.copart.com/lot/1',
      navigateAfterLoadUrl: 'https://evil.example/steal',
    }),
    { opened: false },
  );
  assert.equal(state.windows.length, 1);
});

test('auction window forwards join requests from its own web contents', async () => {
  const { state } = await loadMainReady();
  const handler = state.ipcHandlers.get('app:open-auction-window');
  await handler(
    { sender: state.windows[0].webContents },
    { targetUrl: 'https://www.copart.com/lot/1' },
  );
  const auctionWindow = state.windows[1];

  state.ipcListeners.get('auction:join-request')[0](
    { sender: auctionWindow.webContents },
    'JOINAUCTION__12345_LANE-A',
  );
  assert.match(auctionWindow.webContents.executedScripts.at(-1), /__JXB_TRIGGER_COPART_JOIN__/);
  assert.match(auctionWindow.webContents.executedScripts.at(-1), /12345/);

  const before = auctionWindow.webContents.executedScripts.length;
  state.ipcListeners.get('auction:join-request')[0](
    { sender: auctionWindow.webContents },
    'malformed',
  );
  state.ipcListeners.get('auction:join-request')[0]({ sender: {} }, 'JOINAUCTION__1_2');
  assert.equal(auctionWindow.webContents.executedScripts.length, before);
});

test('auction window forwards confirmed bids to the main window', async () => {
  const { state } = await loadMainReady();
  const mainWindow = state.windows[0];
  const handler = state.ipcHandlers.get('app:open-auction-window');
  await handler({ sender: mainWindow.webContents }, { targetUrl: 'https://www.copart.com/lot/1' });
  const auctionWindow = state.windows[1];

  const bidHandler = state.ipcListeners.get('auction:bid-confirmed')[0];
  bidHandler(
    { sender: auctionWindow.webContents },
    { lotNumber: '12345678', amount: 250, currentUrl: 'https://www.copart.com/lot/1' },
  );
  assert.deepEqual(mainWindow.webContents.sent.at(-1), {
    channel: 'auction:bid-confirmed',
    payload: {
      lotNumber: '12345678',
      amount: 250,
      currentUrl: 'https://www.copart.com/lot/1',
    },
  });

  const sentCount = mainWindow.webContents.sent.length;
  bidHandler({ sender: auctionWindow.webContents }, { lotNumber: 'abc', amount: 10 });
  bidHandler({ sender: auctionWindow.webContents }, { lotNumber: '12345678', amount: -1 });
  bidHandler({ sender: auctionWindow.webContents }, { lotNumber: '12345678', amount: 10 });
  assert.equal(mainWindow.webContents.sent.length, sentCount + 1);
});

test('closing the auction window removes its ipc listeners', async () => {
  const { state } = await loadMainReady();
  await state.ipcHandlers.get('app:open-auction-window')(
    { sender: state.windows[0].webContents },
    { targetUrl: 'https://www.copart.com/lot/1' },
  );
  const auctionWindow = state.windows[1];
  assert.equal(state.ipcListeners.get('auction:join-request').length, 1);

  auctionWindow.emit('closed');

  assert.equal(state.ipcListeners.get('auction:join-request').length, 0);
  assert.equal(state.ipcListeners.get('auction:bid-confirmed').length, 0);
});

test('deep links navigate the main window only within the app origin', async () => {
  const { state } = await loadMainReady();
  const mainWindow = state.windows[0];
  mainWindow.loadedUrls.length = 0;

  state.appListeners.get('open-url')[0](
    { preventDefault: () => {} },
    'jxbidding://live-bidding?lot=1',
  );
  assert.deepEqual(mainWindow.loadedUrls, [`${APP_URL}/live-bidding?lot=1`]);

  mainWindow.loadedUrls.length = 0;
  state.appListeners.get('open-url')[0]({ preventDefault: () => {} }, 'https://evil.example/');
  assert.deepEqual(mainWindow.loadedUrls, []);

  mainWindow.loadedUrls.length = 0;
  state.appListeners.get('open-url')[0]({ preventDefault: () => {} }, 'jxbidding:///bids?page=3');
  assert.deepEqual(mainWindow.loadedUrls, [`${APP_URL}/bids?page=3`]);
});

test('second-instance focuses the main window and handles its deep link', async () => {
  const { state } = await loadMainReady();
  const mainWindow = state.windows[0];
  mainWindow.loadedUrls.length = 0;

  state.appListeners.get('second-instance')[0]({}, ['jxbidding.exe', 'jxbidding://bids?page=2']);

  assert.equal(mainWindow.focused, true);
  assert.deepEqual(mainWindow.loadedUrls, [`${APP_URL}/bids?page=2`]);
});

test('window-all-closed keeps running in the tray until the app is quitting', async () => {
  const { state } = await loadMainReady();

  state.appListeners.get('window-all-closed')[0]();
  assert.equal(state.quitCalled, false);

  state.appListeners.get('before-quit')[0]();
  state.appListeners.get('window-all-closed')[0]();
  assert.equal(state.quitCalled, true);
});

test('menu and tray expose the expected actions', async () => {
  const { state } = await loadMainReady();

  const labels = state.menuTemplates[0].map((entry) => entry.label);
  assert.deepEqual(labels, ['File', 'View', 'Help']);
  assert.ok(
    state.menuTemplates.some((template) => template.some((e) => e.label === 'Show JXBidding')),
  );
});
