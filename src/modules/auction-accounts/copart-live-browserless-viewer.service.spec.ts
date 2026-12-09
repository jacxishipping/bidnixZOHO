import type { IncomingMessage, ServerResponse } from 'http';
import type { Duplex } from 'stream';

import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import type { Response as ExpressResponse } from 'express';
import { sign } from 'jsonwebtoken';

import type { AppConfigService } from '../../config/app-config.service';
import { BrowserlessViewerInteractionType } from './dto/browserless-viewer-interaction.dto';

import { CopartLiveBrowserlessViewerService } from './copart-live-browserless-viewer.service';

type MockProxy = { on: jest.Mock; web: jest.Mock; ws: jest.Mock };

const mockProxies: MockProxy[] = [];

jest.mock('http-proxy', () => ({
  createProxyServer: () => {
    const proxy: MockProxy = { on: jest.fn(), web: jest.fn(), ws: jest.fn() };
    mockProxies.push(proxy);
    return proxy;
  },
}));

const HTTP_PREFIX = '/api/auction-accounts/copart-live/browserless-viewer/';
const WS_PREFIX = '/api/auction-accounts/copart-live/browserless-viewer-ws/';
const JWT_SECRET = 'test-secret';
const TOKEN = sign({ sub: 'user-1', role: 'admin' }, JWT_SECRET);

const createResponse = () => {
  const res = {
    status: jest.fn(),
    setHeader: jest.fn(),
    flushHeaders: jest.fn(),
    writeHead: jest.fn(),
    write: jest.fn(),
    end: jest.fn(),
    on: jest.fn(),
    headersSent: false,
  };
  res.status.mockReturnValue(res);
  res.on.mockReturnValue(res);
  return res;
};

const createRequest = (url: string, headers: Record<string, string> = {}) =>
  ({ url, headers: { host: 'localhost', ...headers } }) as unknown as IncomingMessage;

describe('CopartLiveBrowserlessViewerService', () => {
  let config: { browserlessUrl: string; browserlessToken: string; jwtSecret: string };
  let service: CopartLiveBrowserlessViewerService;
  let cdp: {
    send: jest.Mock;
    on: jest.Mock;
    off: jest.Mock;
    detach: jest.Mock;
  };
  let page: {
    createCDPSession: jest.Mock;
    goto: jest.Mock;
    mouse: { click: jest.Mock; wheel: jest.Mock };
    url: jest.Mock;
  };
  let browser: { close: jest.Mock };
  let fetchMock: jest.Mock;
  const originalFetch = global.fetch;

  const createSession = (cookieExpiresAt: string | null = null) =>
    service.createSession({ accountId: 'acct-1', browser, page, cookieExpiresAt });

  const screencastListener = () => {
    const call = cdp.on.mock.calls.find(([event]) => event === 'Page.screencastFrame');
    return call?.[1] as ((payload: { data?: string; sessionId?: number }) => void) | undefined;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockProxies.length = 0;
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    config = {
      browserlessUrl: 'ws://browserless:3000',
      browserlessToken: 'browserless-token',
      jwtSecret: JWT_SECRET,
    };

    cdp = {
      send: jest.fn(async (method: string) => {
        if (method === 'Target.getTargetInfo') {
          return { targetInfo: { targetId: ' target-1 ' } };
        }
        if (method === 'Page.captureScreenshot') {
          return { data: Buffer.from('prime').toString('base64') };
        }
        return {};
      }),
      on: jest.fn(),
      off: jest.fn(),
      detach: jest.fn().mockResolvedValue(undefined),
    };

    page = {
      createCDPSession: jest.fn().mockResolvedValue(cdp),
      goto: jest.fn().mockResolvedValue(undefined),
      mouse: {
        click: jest.fn().mockResolvedValue(undefined),
        wheel: jest.fn().mockResolvedValue(undefined),
      },
      url: jest.fn().mockReturnValue('https://copart.com/live'),
    };

    browser = { close: jest.fn().mockResolvedValue(undefined) };

    fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ 'Debugger-Version': '1.3.0' }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    service = new CopartLiveBrowserlessViewerService(config as unknown as AppConfigService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('createSession', () => {
    it('creates a CDP-backed session and returns all viewer paths', async () => {
      const result = await createSession();

      expect(cdp.send).toHaveBeenCalledWith('Target.getTargetInfo');
      expect(cdp.on).toHaveBeenCalledWith('Page.screencastFrame', expect.any(Function));
      expect(result).toEqual({
        viewerSessionId: expect.any(String),
        viewerDevtoolsPath: `${HTTP_PREFIX}${result.viewerSessionId}/devtools/inspector.html`,
        viewerWebSocketPath: `${WS_PREFIX}${result.viewerSessionId}`,
        viewerFramePath: expect.stringContaining(result.viewerSessionId),
        viewerInteractionPath: expect.stringContaining(result.viewerSessionId),
        viewerStatusPath: expect.stringContaining(result.viewerSessionId),
        viewerDebuggerVersion: '1.3.0',
      });
      expect(service.hasActiveSession(result.viewerSessionId)).toBe(true);
    });

    it('fetches the debugger version with the token and caches it', async () => {
      await createSession();
      await createSession();

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][0].toString()).toBe(
        'http://browserless:3000/json/version?token=browserless-token',
      );
    });

    it('rejects when the target id is missing', async () => {
      cdp.send.mockResolvedValue({ targetInfo: {} });

      await expect(createSession()).rejects.toThrow('Browserless target id is unavailable');
    });

    it('rejects when browserless metadata is unavailable', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 502, json: jest.fn() });

      await expect(createSession()).rejects.toThrow('Browserless metadata request failed with 502');
    });

    it('rejects when the debugger version is missing', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: jest.fn().mockResolvedValue({}) });

      await expect(createSession()).rejects.toThrow('Debugger-Version');
    });
  });

  describe('session expiry', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-01-01T00:00:00Z'));
    });

    it('expires sessions after the 15 minute fallback TTL', async () => {
      const { viewerSessionId } = await createSession();

      jest.advanceTimersByTime(15 * 60 * 1000 - 1);
      expect(service.hasActiveSession(viewerSessionId)).toBe(true);

      jest.advanceTimersByTime(2);
      expect(service.hasActiveSession(viewerSessionId)).toBe(false);
      await jest.advanceTimersByTimeAsync(0);
      expect(browser.close).toHaveBeenCalled();
    });

    it('honours an earlier cookie expiry', async () => {
      const { viewerSessionId } = await createSession(
        new Date('2024-01-01T00:05:00Z').toISOString(),
      );

      jest.advanceTimersByTime(5 * 60 * 1000 + 1);
      expect(service.hasActiveSession(viewerSessionId)).toBe(false);
    });

    it('clamps a far-future cookie expiry to the fallback TTL', async () => {
      const { viewerSessionId } = await createSession(
        new Date('2030-01-01T00:00:00Z').toISOString(),
      );

      jest.advanceTimersByTime(15 * 60 * 1000 + 1);
      expect(service.hasActiveSession(viewerSessionId)).toBe(false);
    });

    it('keeps at least one minute for already-expired cookies', async () => {
      const { viewerSessionId } = await createSession(
        new Date('2023-12-31T00:00:00Z').toISOString(),
      );

      jest.advanceTimersByTime(59 * 1000);
      expect(service.hasActiveSession(viewerSessionId)).toBe(true);

      jest.advanceTimersByTime(2 * 1000);
      expect(service.hasActiveSession(viewerSessionId)).toBe(false);
    });
  });

  describe('interact', () => {
    it('rejects unknown sessions', async () => {
      await expect(
        service.interact('missing', { type: BrowserlessViewerInteractionType.SCROLL }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('clicks at the given coordinates', async () => {
      const { viewerSessionId } = await createSession();

      await expect(
        service.interact(viewerSessionId, {
          type: BrowserlessViewerInteractionType.CLICK,
          x: 10,
          y: 20,
        }),
      ).resolves.toEqual({ ok: true });
      expect(page.mouse.click).toHaveBeenCalledWith(10, 20);
    });

    it('requires coordinates for clicks', async () => {
      const { viewerSessionId } = await createSession();

      await expect(
        service.interact(viewerSessionId, { type: BrowserlessViewerInteractionType.CLICK }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(page.mouse.click).not.toHaveBeenCalled();
    });

    it('scrolls with a default delta when none is given', async () => {
      const { viewerSessionId } = await createSession();

      await service.interact(viewerSessionId, { type: BrowserlessViewerInteractionType.SCROLL });

      expect(page.mouse.wheel).toHaveBeenCalledWith({ deltaY: 0 });
    });
  });

  describe('navigateSession', () => {
    it('does nothing when the URL is already loaded', async () => {
      page.url.mockReturnValue('https://copart.com/live/');
      const { viewerSessionId } = await createSession();

      await service.navigateSession(viewerSessionId, 'https://copart.com/live');

      expect(page.goto).not.toHaveBeenCalled();
    });

    it('navigates, clears the frame and primes a new one', async () => {
      const { viewerSessionId } = await createSession();
      const status = createResponse();
      service.streamStatus(viewerSessionId, status as unknown as ExpressResponse);
      status.write.mockClear();
      cdp.send.mockClear();

      await service.navigateSession(viewerSessionId, 'https://copart.com/other');

      expect(page.goto).toHaveBeenCalledWith('https://copart.com/other', {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
      expect(status.write).toHaveBeenCalledWith(expect.stringContaining('"latestFrameAtMs":null'));
      expect(cdp.send).toHaveBeenCalledWith('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 70,
      });
    });

    it('rejects unknown sessions', async () => {
      await expect(service.navigateSession('missing', 'https://x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('handleRequest', () => {
    it('returns false for unrelated paths', () => {
      const res = createResponse() as unknown as ServerResponse;

      expect(service.handleRequest(createRequest('/health'), res)).toBe(false);
      expect(res.writeHead).not.toHaveBeenCalled();
    });

    it('rejects unauthenticated requests', async () => {
      const { viewerSessionId } = await createSession();
      const res = createResponse() as unknown as ServerResponse;

      expect(service.handleRequest(createRequest(`${HTTP_PREFIX}${viewerSessionId}`), res)).toBe(
        true,
      );
      expect(res.writeHead).toHaveBeenCalledWith(401, expect.anything());
      expect(res.end).toHaveBeenCalledWith('Authentication required');
    });

    it('accepts the access-token cookie', async () => {
      const { viewerSessionId } = await createSession();
      const res = createResponse() as unknown as ServerResponse;

      service.handleRequest(
        createRequest(`${HTTP_PREFIX}${viewerSessionId}`, {
          cookie: `theme=dark; jxbidding_access_token=${encodeURIComponent(TOKEN)}`,
        }),
        res,
      );

      expect(res.writeHead).not.toHaveBeenCalledWith(401, expect.anything());
      expect(mockProxies[0].web).toHaveBeenCalled();
    });

    it('responds 410 for an unknown session', () => {
      const res = createResponse() as unknown as ServerResponse;

      service.handleRequest(
        createRequest(`${HTTP_PREFIX}missing/devtools/inspector.html`, {
          authorization: `Bearer ${TOKEN}`,
        }),
        res,
      );

      expect(res.writeHead).toHaveBeenCalledWith(410, expect.anything());
    });

    it('responds 503 when browserless is not configured', async () => {
      const { viewerSessionId } = await createSession();
      config.browserlessUrl = '';
      const res = createResponse() as unknown as ServerResponse;

      service.handleRequest(
        createRequest(`${HTTP_PREFIX}${viewerSessionId}`, {
          authorization: `Bearer ${TOKEN}`,
        }),
        res,
      );

      expect(res.writeHead).toHaveBeenCalledWith(503, expect.anything());
    });

    it('rejects traversal and non-devtools paths', async () => {
      const { viewerSessionId } = await createSession();
      const auth = { authorization: `Bearer ${TOKEN}` };

      for (const suffix of ['api/secret', 'devtools/..%2fsecret']) {
        const res = createResponse() as unknown as ServerResponse;
        service.handleRequest(
          createRequest(`${HTTP_PREFIX}${viewerSessionId}/${suffix}`, auth),
          res,
        );
        expect(res.writeHead).toHaveBeenCalledWith(400, expect.anything());
      }

      expect(mockProxies[0].web).not.toHaveBeenCalled();
    });

    it('proxies devtools requests to browserless', async () => {
      const { viewerSessionId } = await createSession();
      const res = createResponse() as unknown as ServerResponse;
      const req = createRequest(
        `${HTTP_PREFIX}${viewerSessionId}/devtools/inspector.html?panel=1`,
        {
          authorization: `Bearer ${TOKEN}`,
        },
      );

      expect(service.handleRequest(req, res)).toBe(true);

      expect(req.url).toBe('/devtools/inspector.html?panel=1');
      expect(mockProxies[0].web).toHaveBeenCalledWith(req, res, {
        target: 'http://browserless:3000',
      });
    });

    it('defaults to the inspector when no devtools path is given', async () => {
      const { viewerSessionId } = await createSession();
      const req = createRequest(`${HTTP_PREFIX}${viewerSessionId}`, {
        authorization: `Bearer ${TOKEN}`,
      });

      service.handleRequest(req, createResponse() as unknown as ServerResponse);

      expect(req.url).toBe('/devtools/inspector.html');
    });
  });

  describe('handleUpgrade', () => {
    const socket = () => ({ write: jest.fn(), destroy: jest.fn() }) as unknown as Duplex;

    it('returns false for unrelated paths', () => {
      expect(service.handleUpgrade(createRequest('/health'), socket(), Buffer.alloc(0))).toBe(
        false,
      );
    });

    it('rejects unauthenticated upgrades', async () => {
      const { viewerSessionId } = await createSession();
      const ws = socket();

      expect(
        service.handleUpgrade(createRequest(`${WS_PREFIX}${viewerSessionId}`), ws, Buffer.alloc(0)),
      ).toBe(true);
      expect(ws.write).toHaveBeenCalledWith('HTTP/1.1 401 Unauthorized\r\n\r\n');
      expect(ws.destroy).toHaveBeenCalled();
    });

    it('responds 410 for an unknown session', () => {
      const ws = socket();

      service.handleUpgrade(
        createRequest(`${WS_PREFIX}missing`, { authorization: `Bearer ${TOKEN}` }),
        ws,
        Buffer.alloc(0),
      );

      expect(ws.write).toHaveBeenCalledWith('HTTP/1.1 410 Gone\r\n\r\n');
    });

    it('responds 503 when browserless is not configured', async () => {
      const { viewerSessionId } = await createSession();
      config.browserlessUrl = '';
      const ws = socket();

      service.handleUpgrade(
        createRequest(`${WS_PREFIX}${viewerSessionId}`, { authorization: `Bearer ${TOKEN}` }),
        ws,
        Buffer.alloc(0),
      );

      expect(ws.write).toHaveBeenCalledWith('HTTP/1.1 503 Service Unavailable\r\n\r\n');
    });

    it('proxies the websocket to the CDP target', async () => {
      const { viewerSessionId } = await createSession();
      const ws = socket();
      const req = createRequest(`${WS_PREFIX}${viewerSessionId}`, {
        authorization: `Bearer ${TOKEN}`,
      });

      expect(service.handleUpgrade(req, ws, Buffer.alloc(0))).toBe(true);

      expect(req.url).toBe('/devtools/page/target-1?token=browserless-token');
      expect(mockProxies[1].ws).toHaveBeenCalledWith(req, ws, Buffer.alloc(0), {
        target: 'ws://browserless:3000',
      });
    });
  });

  describe('streaming', () => {
    it('writes the status event immediately', async () => {
      const { viewerSessionId } = await createSession();
      const res = createResponse();

      service.streamStatus(viewerSessionId, res as unknown as ExpressResponse);

      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/event-stream');
      expect(res.write).toHaveBeenCalledWith('data: {"latestFrameAtMs":null}\n\n');
    });

    it('writes the current frame and starts the screencast', async () => {
      const { viewerSessionId } = await createSession();
      const res = createResponse();

      await service.streamFrames(viewerSessionId, res as unknown as ExpressResponse);

      expect(res.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'multipart/x-mixed-replace; boundary=frame',
      );
      expect(res.write).toHaveBeenCalledWith('--frame\r\n');
      expect(res.write).toHaveBeenCalledWith(Buffer.from('prime'));
      expect(cdp.send).toHaveBeenCalledWith('Page.enable');
      expect(cdp.send).toHaveBeenCalledWith('Page.startScreencast', {
        format: 'jpeg',
        quality: 70,
        everyNthFrame: 1,
        maxWidth: 1280,
        maxHeight: 720,
      });
    });

    it('broadcasts screencast frames, acks them and updates status', async () => {
      const { viewerSessionId } = await createSession();
      const frameRes = createResponse();
      const statusRes = createResponse();
      await service.streamFrames(viewerSessionId, frameRes as unknown as ExpressResponse);
      service.streamStatus(viewerSessionId, statusRes as unknown as ExpressResponse);
      frameRes.write.mockClear();
      statusRes.write.mockClear();

      screencastListener()?.({ data: Buffer.from('next').toString('base64'), sessionId: 7 });
      await Promise.resolve();

      expect(frameRes.write).toHaveBeenCalledWith(Buffer.from('next'));
      expect(statusRes.write).toHaveBeenCalledWith(expect.stringContaining('"latestFrameAtMs":'));
      expect(cdp.send).toHaveBeenCalledWith('Page.screencastFrameAck', { sessionId: 7 });
    });

    it('propagates screencast startup failures before headers are sent', async () => {
      const { viewerSessionId } = await createSession();
      cdp.send.mockImplementation(async (method: string) => {
        if (method === 'Page.startScreencast') throw new Error('screencast unavailable');
        return {};
      });
      const res = createResponse();

      await expect(
        service.streamFrames(viewerSessionId, res as unknown as ExpressResponse),
      ).rejects.toThrow('screencast unavailable');
    });
  });

  describe('disposeSession', () => {
    it('closes the browser, detaches the listener and ends subscribers', async () => {
      const { viewerSessionId } = await createSession();
      const frameRes = createResponse();
      const statusRes = createResponse();
      await service.streamFrames(viewerSessionId, frameRes as unknown as ExpressResponse);
      service.streamStatus(viewerSessionId, statusRes as unknown as ExpressResponse);
      const listener = screencastListener();

      await service.disposeSession(viewerSessionId);

      expect(service.hasActiveSession(viewerSessionId)).toBe(false);
      expect(cdp.send).toHaveBeenCalledWith('Page.stopScreencast');
      expect(cdp.off).toHaveBeenCalledWith('Page.screencastFrame', listener);
      expect(cdp.detach).toHaveBeenCalled();
      expect(browser.close).toHaveBeenCalled();
      expect(frameRes.end).toHaveBeenCalled();
      expect(statusRes.end).toHaveBeenCalled();
    });

    it('is a no-op for unknown sessions', async () => {
      await expect(service.disposeSession('missing')).resolves.toBeUndefined();
      expect(browser.close).not.toHaveBeenCalled();
    });

    it('swallows browser close failures', async () => {
      browser.close.mockRejectedValue(new Error('already closed'));
      const { viewerSessionId } = await createSession();

      await expect(service.disposeSession(viewerSessionId)).resolves.toBeUndefined();
      expect(Logger.prototype.warn).toHaveBeenCalledWith(expect.stringContaining('already closed'));
    });
  });
});
