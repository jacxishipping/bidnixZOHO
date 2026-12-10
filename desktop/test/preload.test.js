'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

function loadPreload() {
  const exposed = {};
  const invocations = [];
  const listeners = new Map();

  const ipcRenderer = {
    invoke: (channel, payload) => {
      invocations.push({ channel, payload });
      return Promise.resolve('invoked');
    },
    on: (channel, listener) => {
      listeners.set(channel, listener);
    },
    removeListener: (channel, listener) => {
      if (listeners.get(channel) === listener) {
        listeners.delete(channel);
      }
    },
    removeAllListeners: (channel) => {
      listeners.delete(channel);
    },
  };

  const fakeElectron = {
    contextBridge: {
      exposeInMainWorld: (key, value) => {
        exposed[key] = value;
      },
    },
    ipcRenderer,
  };

  const originalLoad = Module._load;
  Module._load = function (request) {
    if (request === 'electron') {
      return fakeElectron;
    }
    return originalLoad.apply(this, arguments);
  };

  const modulePath = require.resolve('../src/preload');
  delete require.cache[modulePath];
  require('../src/preload');
  Module._load = originalLoad;
  delete require.cache[modulePath];

  return { bridge: exposed.jxbiddingDesktop, invocations, listeners };
}

test('exposes the desktop bridge under a single namespace', () => {
  const { bridge } = loadPreload();
  assert.ok(bridge);
  assert.deepEqual(Object.keys(bridge).sort(), [
    'checkForUpdates',
    'getMetadata',
    'installUpdate',
    'onAuctionBidConfirmed',
    'onUpdateDownloaded',
    'openAuctionWindow',
    'reload',
    'showNotification',
  ]);
});

test('simple bridge methods invoke their channels', async () => {
  const { bridge, invocations } = loadPreload();

  assert.equal(await bridge.getMetadata(), 'invoked');
  assert.equal(await bridge.reload(), 'invoked');
  assert.equal(await bridge.checkForUpdates(), 'invoked');
  assert.equal(await bridge.installUpdate(), 'invoked');
  assert.equal(await bridge.showNotification('Title', 'Body'), 'invoked');

  assert.deepEqual(
    invocations.map((entry) => entry.channel),
    [
      'app:get-metadata',
      'app:reload',
      'app:check-for-updates',
      'app:install-update',
      'app:show-notification',
    ],
  );
  assert.deepEqual(invocations[4].payload, { title: 'Title', body: 'Body' });
});

test('openAuctionWindow normalizes options before sending them to the main process', async () => {
  const { bridge, invocations } = loadPreload();

  await bridge.openAuctionWindow('https://www.copart.com/lot/1', 'a=1', {
    focusAuctionLayout: true,
    cookies: [{ name: 'a', value: '1' }],
    navigateAfterLoadUrl: 'https://www.copart.com/lot/1',
  });

  assert.deepEqual(invocations[0], {
    channel: 'app:open-auction-window',
    payload: {
      targetUrl: 'https://www.copart.com/lot/1',
      cookieHeader: 'a=1',
      focusAuctionLayout: true,
      cookies: [{ name: 'a', value: '1' }],
      navigateAfterLoadUrl: 'https://www.copart.com/lot/1',
    },
  });
});

test('openAuctionWindow falls back to safe defaults for missing options', async () => {
  const { bridge, invocations } = loadPreload();

  await bridge.openAuctionWindow('https://www.copart.com/lot/1', undefined, undefined);
  await bridge.openAuctionWindow('https://www.copart.com/lot/1', 'a=1', {
    cookies: 'not-an-array',
    navigateAfterLoadUrl: 42,
  });

  assert.deepEqual(invocations[0].payload, {
    targetUrl: 'https://www.copart.com/lot/1',
    cookieHeader: undefined,
    focusAuctionLayout: false,
    cookies: [],
    navigateAfterLoadUrl: undefined,
  });
  assert.deepEqual(invocations[1].payload, {
    targetUrl: 'https://www.copart.com/lot/1',
    cookieHeader: 'a=1',
    focusAuctionLayout: false,
    cookies: [],
    navigateAfterLoadUrl: undefined,
  });
});

test('openAuctionWindow still forwards the request when the url cannot be parsed', async () => {
  const { bridge, invocations } = loadPreload();
  const messages = [];
  const originalInfo = console.info;
  console.info = (...args) => messages.push(args);

  try {
    await bridge.openAuctionWindow('not a url', 'a=1', { focusAuctionLayout: true });
  } finally {
    console.info = originalInfo;
  }

  assert.equal(invocations[0].payload.targetUrl, 'not a url');
  assert.equal(messages.length, 1);
  assert.equal(messages[0][1].focusAuctionLayout, true);
});

test('onAuctionBidConfirmed unwraps the payload and unsubscribes', () => {
  const { bridge, listeners } = loadPreload();
  const received = [];

  const unsubscribe = bridge.onAuctionBidConfirmed((payload) => received.push(payload));
  const listener = listeners.get('auction:bid-confirmed');
  assert.equal(typeof listener, 'function');

  listener({ sender: 'main' }, { vehicleId: 'v1' });
  assert.deepEqual(received, [{ vehicleId: 'v1' }]);

  unsubscribe();
  assert.equal(listeners.has('auction:bid-confirmed'), false);
});

test('onUpdateDownloaded unwraps the info and clears its listeners', () => {
  const { bridge, listeners } = loadPreload();
  const received = [];

  const unsubscribe = bridge.onUpdateDownloaded((info) => received.push(info));
  listeners.get('app:update-downloaded')({}, { version: '1.2.3' });
  assert.deepEqual(received, [{ version: '1.2.3' }]);

  unsubscribe();
  assert.equal(listeners.has('app:update-downloaded'), false);
});
