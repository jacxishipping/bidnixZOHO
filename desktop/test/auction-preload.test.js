'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const STYLE_ID = 'jxb-copart-early-focus-style';

function loadAuctionPreload({
  documentElement = {},
  existingStyle = null,
  origin = 'https://www.copart.com',
} = {}) {
  const appended = [];
  const styleElements = new Map();
  if (existingStyle) {
    styleElements.set(STYLE_ID, existingStyle);
  }

  const document = {
    documentElement,
    head: { appendChild: (node) => appended.push(node) },
    getElementById: (id) => styleElements.get(id) || null,
    createElement: (tag) => {
      const element = {
        tag,
        textContent: '',
        _id: '',
        get id() {
          return this._id;
        },
        set id(value) {
          this._id = value;
          styleElements.set(value, this);
        },
      };
      return element;
    },
  };

  const sent = [];
  const windowListeners = new Map();
  const window = {
    location: { origin },
    addEventListener: (type, handler) => {
      const handlers = windowListeners.get(type) || [];
      handlers.push(handler);
      windowListeners.set(type, handlers);
    },
  };

  const originalWindow = global.window;
  const originalDocument = global.document;
  global.window = window;
  global.document = document;

  const originalLoad = Module._load;
  Module._load = function (request) {
    if (request === 'electron') {
      return { ipcRenderer: { send: (channel, payload) => sent.push({ channel, payload }) } };
    }
    return originalLoad.apply(this, arguments);
  };

  const modulePath = require.resolve('../src/auction-preload');
  delete require.cache[modulePath];
  try {
    require('../src/auction-preload');
  } finally {
    Module._load = originalLoad;
    delete require.cache[modulePath];
  }

  // The message handler compares event.source against the window it closed
  // over, so the fake globals must stay installed while the test runs.
  const dispose = () => {
    global.window = originalWindow;
    global.document = originalDocument;
  };

  return {
    appended,
    sent,
    windowListeners,
    dispose,
    message: (data, overrides = {}) =>
      windowListeners.get('message')[0]({
        source: window,
        origin,
        data,
        ...overrides,
      }),
  };
}

test('injects the early Copart focus style once', (t) => {
  const { appended, windowListeners, dispose } = loadAuctionPreload();
  t.after(dispose);

  assert.equal(appended.length, 1);
  assert.equal(appended[0].tag, 'style');
  assert.equal(appended[0].id, STYLE_ID);
  assert.match(appended[0].textContent, /header/);
  assert.equal(windowListeners.has('DOMContentLoaded'), false);
});

test('does not inject again when the style already exists', (t) => {
  const { appended, windowListeners, dispose } = loadAuctionPreload({
    existingStyle: { id: STYLE_ID },
  });
  t.after(dispose);

  assert.equal(appended.length, 0);
  assert.equal(windowListeners.has('DOMContentLoaded'), false);
});

test('registers a DOMContentLoaded retry when the document is not ready', (t) => {
  const { appended, windowListeners, dispose } = loadAuctionPreload({ documentElement: null });
  t.after(dispose);

  assert.equal(appended.length, 0);
  assert.equal(windowListeners.get('DOMContentLoaded').length, 1);
});

test('forwards JOINAUCTION messages from the same window and origin', (t) => {
  const { sent, message, dispose } = loadAuctionPreload();
  t.after(dispose);

  message('JOINAUCTION__{"lot":1}');

  assert.deepEqual(sent, [{ channel: 'auction:join-request', payload: 'JOINAUCTION__{"lot":1}' }]);
});

test('ignores messages from another source or origin', (t) => {
  const { sent, message, dispose } = loadAuctionPreload();
  t.after(dispose);

  message('JOINAUCTION__{}', { source: {} });
  message('JOINAUCTION__{}', { origin: 'https://evil.example' });

  assert.deepEqual(sent, []);
});

test('ignores non-string message data', (t) => {
  const { sent, message, dispose } = loadAuctionPreload();
  t.after(dispose);

  message({ type: 'JOINAUCTION__' });

  assert.deepEqual(sent, []);
});

test('parses BIDCONFIRMED payloads and ignores malformed ones', (t) => {
  const { sent, message, dispose } = loadAuctionPreload();
  t.after(dispose);

  message(`BIDCONFIRMED__${JSON.stringify({ lot: 7 })}`);
  message('BIDCONFIRMED__{oops');
  message('something else');

  assert.deepEqual(sent, [{ channel: 'auction:bid-confirmed', payload: { lot: 7 } }]);
});
