import { randomUUID } from 'crypto';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Response as ExpressResponse } from 'express';
import type { IncomingMessage } from 'http';
import type { ServerResponse } from 'http';
import type { Duplex } from 'stream';
import * as httpProxy from 'http-proxy';

import { AppConfigService } from '../../config/app-config.service';
import {
  BrowserlessViewerInteractionDto,
  BrowserlessViewerInteractionType,
} from './dto/browserless-viewer-interaction.dto';

const VIEWER_SESSION_TTL_MS = 15 * 60 * 1000;
const VIEWER_HTTP_PATH_PREFIX = '/api/auction-accounts/copart-live/browserless-viewer/';
const VIEWER_WS_PATH_PREFIX = '/api/auction-accounts/copart-live/browserless-viewer-ws/';
const VIEWER_FRAME_PATH_PREFIX = '/api/auction-accounts/copart-live/browserless-viewer-frame/';
const VIEWER_INTERACTION_PATH_PREFIX =
  '/api/auction-accounts/copart-live/browserless-viewer-interaction/';
const VIEWER_STATUS_PATH_PREFIX = '/api/auction-accounts/copart-live/browserless-viewer-status/';
const VIEWER_STREAM_BOUNDARY = 'frame';
const VIEWER_STREAM_MAX_WIDTH = 1280;
const VIEWER_STREAM_MAX_HEIGHT = 720;

type BrowserlessViewerCdpSession = {
  send: (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>;
  on: (
    event: 'Page.screencastFrame',
    listener: (payload: BrowserlessViewerScreencastFrame) => void,
  ) => void;
  off?: (
    event: 'Page.screencastFrame',
    listener: (payload: BrowserlessViewerScreencastFrame) => void,
  ) => void;
  removeListener?: (
    event: 'Page.screencastFrame',
    listener: (payload: BrowserlessViewerScreencastFrame) => void,
  ) => void;
  detach?: () => Promise<void>;
};

type BrowserlessViewerScreencastFrame = {
  data?: string;
  sessionId?: number;
};

export type BrowserlessViewerPage = {
  createCDPSession: () => Promise<BrowserlessViewerCdpSession>;
  goto: (
    url: string,
    options?: {
      waitUntil?: 'domcontentloaded' | 'load' | 'networkidle0' | 'networkidle2';
      timeout?: number;
    },
  ) => Promise<unknown>;
  mouse: {
    click: (x: number, y: number) => Promise<void>;
    wheel: (options: { deltaY: number }) => Promise<void>;
  };
  url: () => string;
};

type BrowserlessViewerSession = {
  id: string;
  accountId: string;
  browser: { close: () => Promise<void> | void };
  page: BrowserlessViewerPage;
  cdpClient: BrowserlessViewerCdpSession;
  latestFrame: Buffer | null;
  latestFrameAtMs: number | null;
  screencastActive: boolean;
  streamSubscribers: Map<string, ExpressResponse>;
  statusSubscribers: Map<string, ExpressResponse>;
  onScreencastFrame: (payload: BrowserlessViewerScreencastFrame) => void;
  targetId: string;
  debuggerVersion: string;
  expiresAtMs: number;
};

type CreateBrowserlessViewerSessionInput = {
  accountId: string;
  browser: { close: () => Promise<void> | void };
  page: BrowserlessViewerPage;
  cookieExpiresAt: string | null;
};

export type BrowserlessViewerSessionResult = {
  viewerSessionId: string;
  viewerDevtoolsPath: string;
  viewerWebSocketPath: string;
  viewerFramePath: string;
  viewerInteractionPath: string;
  viewerStatusPath: string;
  viewerDebuggerVersion: string;
};

@Injectable()
export class CopartLiveBrowserlessViewerService {
  private readonly logger = new Logger(CopartLiveBrowserlessViewerService.name);
  private readonly sessions = new Map<string, BrowserlessViewerSession>();
  private readonly httpProxy = httpProxy.createProxyServer({
    changeOrigin: true,
    secure: false,
    xfwd: true,
  });
  private readonly wsProxy = httpProxy.createProxyServer({
    changeOrigin: true,
    ws: true,
    secure: false,
    xfwd: true,
  });
  private browserlessDebuggerVersionPromise: Promise<string> | null = null;

  constructor(private readonly configService: AppConfigService) {
    this.httpProxy.on('error', (error, _req, res) => {
      this.logger.warn(
        `Browserless viewer HTTP proxy failed: ${error instanceof Error ? error.message : error}`,
      );

      if (res && 'headersSent' in res && !res.headersSent) {
        (res as ServerResponse).writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      }

      if (res && 'end' in res) {
        (res as ServerResponse).end('Browserless viewer proxy failed');
      }
    });

    this.wsProxy.on('error', (error, _req, socket) => {
      this.logger.warn(
        `Browserless viewer websocket proxy failed: ${error instanceof Error ? error.message : error}`,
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

  async createSession(
    input: CreateBrowserlessViewerSessionInput,
  ): Promise<BrowserlessViewerSessionResult> {
    this.cleanupExpiredSessions();

    const cdpClient = await input.page.createCDPSession();
    const targetId = await this.resolveTargetId(cdpClient);
    const debuggerVersion = await this.resolveBrowserlessDebuggerVersion();
    const viewerSessionId = randomUUID();
    const onScreencastFrame = (payload: BrowserlessViewerScreencastFrame) => {
      void this.handleScreencastFrame(viewerSessionId, payload);
    };

    cdpClient.on('Page.screencastFrame', onScreencastFrame);

    this.sessions.set(viewerSessionId, {
      id: viewerSessionId,
      accountId: input.accountId,
      browser: input.browser,
      page: input.page,
      cdpClient,
      latestFrame: null,
      latestFrameAtMs: null,
      screencastActive: false,
      streamSubscribers: new Map(),
      statusSubscribers: new Map(),
      onScreencastFrame,
      targetId,
      debuggerVersion,
      expiresAtMs: this.normalizeSessionExpiry(input.cookieExpiresAt),
    });

    return {
      viewerSessionId,
      viewerDevtoolsPath: `${VIEWER_HTTP_PATH_PREFIX}${viewerSessionId}/devtools/inspector.html`,
      viewerWebSocketPath: `${VIEWER_WS_PATH_PREFIX}${viewerSessionId}`,
      viewerFramePath: `${VIEWER_FRAME_PATH_PREFIX}${viewerSessionId}`,
      viewerInteractionPath: `${VIEWER_INTERACTION_PATH_PREFIX}${viewerSessionId}`,
      viewerStatusPath: `${VIEWER_STATUS_PATH_PREFIX}${viewerSessionId}`,
      viewerDebuggerVersion: debuggerVersion,
    };
  }

  streamStatus(sessionId: string, res: ExpressResponse) {
    const session = this.requireSession(sessionId);
    const subscriberId = randomUUID();

    this.prepareStatusResponse(res);
    session.statusSubscribers.set(subscriberId, res);

    const cleanup = () => {
      const activeSession = this.sessions.get(sessionId);

      if (!activeSession) {
        return;
      }

      activeSession.statusSubscribers.delete(subscriberId);
    };

    res.on('close', cleanup);
    res.on('finish', cleanup);

    this.writeStatusEvent(res, session.latestFrameAtMs);
  }

  async streamFrames(sessionId: string, res: ExpressResponse) {
    const session = this.requireSession(sessionId);
    const subscriberId = randomUUID();

    this.prepareStreamResponse(res);
    session.streamSubscribers.set(subscriberId, res);

    const cleanup = () => {
      void this.removeStreamSubscriber(sessionId, subscriberId);
    };

    res.on('close', cleanup);
    res.on('finish', cleanup);

    if (session.latestFrame) {
      this.writeFrameChunk(res, session.latestFrame);
    } else {
      await this.primeInitialFrame(session);

      if (session.latestFrame) {
        this.writeFrameChunk(res, session.latestFrame);
      }
    }

    try {
      await this.ensureScreencastStarted(session);
    } catch (error) {
      await this.removeStreamSubscriber(sessionId, subscriberId);

      if (!res.headersSent) {
        throw error;
      }

      res.end();
    }
  }

  async interact(sessionId: string, dto: BrowserlessViewerInteractionDto) {
    const session = this.requireSession(sessionId);

    if (dto.type === BrowserlessViewerInteractionType.CLICK) {
      if (typeof dto.x !== 'number' || typeof dto.y !== 'number') {
        throw new BadRequestException('Click interactions require x and y coordinates.');
      }

      await session.page.mouse.click(dto.x, dto.y);
      return { ok: true };
    }

    if (dto.type === BrowserlessViewerInteractionType.SCROLL) {
      await session.page.mouse.wheel({ deltaY: dto.deltaY ?? 0 });
      return { ok: true };
    }

    throw new BadRequestException('Unsupported viewer interaction.');
  }

  hasActiveSession(sessionId: string) {
    return this.getSession(sessionId) != null;
  }

  async disposeSession(sessionId: string) {
    const session = this.sessions.get(sessionId);

    if (!session) {
      return;
    }

    await this.disposeSessionInternal(sessionId, session);
  }

  async navigateSession(sessionId: string, targetUrl: string) {
    const session = this.requireSession(sessionId);

    if (
      this.normalizeComparableUrl(session.page.url()) === this.normalizeComparableUrl(targetUrl)
    ) {
      return;
    }

    session.latestFrame = null;
    session.latestFrameAtMs = null;

    for (const statusResponse of session.statusSubscribers.values()) {
      try {
        this.writeStatusEvent(statusResponse, null);
      } catch {
        statusResponse.end();
      }
    }

    await session.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await this.primeInitialFrame(session);
  }

  handleRequest(req: IncomingMessage, res: ServerResponse) {
    const requestUrl = this.parseIncomingUrl(req);

    if (!requestUrl || !requestUrl.pathname.startsWith(VIEWER_HTTP_PATH_PREFIX)) {
      return false;
    }

    if (!this.isAuthorizedViewerRequest(req)) {
      res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Authentication required');
      return true;
    }

    const remainder = requestUrl.pathname.slice(VIEWER_HTTP_PATH_PREFIX.length);
    const [sessionId, ...pathParts] = remainder.split('/');
    const session = this.getSession(sessionId);

    if (!session) {
      res.writeHead(410, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Browserless viewer session expired');
      return true;
    }

    const browserlessHttpOrigin = this.resolveBrowserlessHttpOrigin();

    if (!browserlessHttpOrigin) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Browserless viewer is unavailable');
      return true;
    }

    const requestedPath = pathParts.join('/');
    const normalizedPath = requestedPath.replace(/^\/+|\/+$/g, '');
    if (
      normalizedPath.includes('..') ||
      (normalizedPath && normalizedPath !== 'devtools' && !normalizedPath.startsWith('devtools/'))
    ) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Invalid Browserless viewer path');
      return true;
    }

    const upstreamViewerPath =
      !normalizedPath || normalizedPath === 'devtools' ? 'devtools/inspector.html' : normalizedPath;
    const upstreamPath = `/${upstreamViewerPath}${requestUrl.search}`;
    req.url = upstreamPath;

    this.httpProxy.web(req, res, {
      target: browserlessHttpOrigin,
    });

    return true;
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const requestUrl = this.parseIncomingUrl(req);

    if (!requestUrl || !requestUrl.pathname.startsWith(VIEWER_WS_PATH_PREFIX)) {
      return false;
    }

    if (!this.isAuthorizedViewerRequest(req)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return true;
    }

    const sessionId = requestUrl.pathname.slice(VIEWER_WS_PATH_PREFIX.length).split('/')[0];
    const session = this.getSession(sessionId);

    if (!session) {
      socket.write('HTTP/1.1 410 Gone\r\n\r\n');
      socket.destroy();
      return true;
    }

    const upstreamWebSocketPath = new URL(`/devtools/page/${session.targetId}`, 'ws://browserless');
    upstreamWebSocketPath.searchParams.set('token', this.configService.browserlessToken);
    req.url = `${upstreamWebSocketPath.pathname}${upstreamWebSocketPath.search}`;

    const browserlessWsOrigin = this.resolveBrowserlessWsOrigin();

    if (!browserlessWsOrigin) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
      socket.destroy();
      return true;
    }

    this.wsProxy.ws(req, socket, head, {
      target: browserlessWsOrigin,
    });

    return true;
  }

  private getSession(sessionId: string) {
    this.cleanupExpiredSessions();

    const session = this.sessions.get(sessionId);

    if (!session) {
      return null;
    }

    if (session.expiresAtMs <= Date.now()) {
      void this.disposeSessionInternal(sessionId, session);
      return null;
    }

    return session;
  }

  private requireSession(sessionId: string) {
    const session = this.getSession(sessionId);

    if (!session) {
      throw new NotFoundException('Browserless viewer session expired');
    }

    return session;
  }

  private cleanupExpiredSessions() {
    const now = Date.now();

    for (const [sessionId, session] of this.sessions.entries()) {
      if (session.expiresAtMs <= now) {
        void this.disposeSessionInternal(sessionId, session);
      }
    }
  }

  private async disposeSessionInternal(sessionId: string, session: BrowserlessViewerSession) {
    this.sessions.delete(sessionId);

    for (const response of session.streamSubscribers.values()) {
      try {
        response.end();
      } catch {
        // ignore end failures while disposing the session
      }
    }

    for (const response of session.statusSubscribers.values()) {
      try {
        response.end();
      } catch {
        // ignore end failures while disposing the session
      }
    }

    session.streamSubscribers.clear();
    session.statusSubscribers.clear();

    await this.stopScreencast(session).catch(() => undefined);
    this.detachScreencastListener(session);

    if (typeof session.cdpClient.detach === 'function') {
      await session.cdpClient.detach().catch(() => undefined);
    }

    try {
      await session.browser.close();
    } catch (error) {
      this.logger.warn(
        `Failed to close expired Browserless viewer session ${sessionId}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  private normalizeSessionExpiry(cookieExpiresAt: string | null) {
    const fallback = Date.now() + VIEWER_SESSION_TTL_MS;

    if (!cookieExpiresAt) {
      return fallback;
    }

    const parsed = new Date(cookieExpiresAt).getTime();

    if (!Number.isFinite(parsed)) {
      return fallback;
    }

    return Math.max(Date.now() + 60_000, Math.min(parsed, fallback));
  }

  private normalizeComparableUrl(value: string) {
    return value.trim().replace(/\/$/, '');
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

  private resolveBrowserlessWsOrigin() {
    const browserlessOrigin = this.resolveBrowserlessOrigin();

    if (!browserlessOrigin) {
      return null;
    }

    return browserlessOrigin.replace(/^http/i, 'ws');
  }

  private isAuthorizedViewerRequest(req: IncomingMessage): boolean {
    try {
      const authHeader = req.headers.authorization;
      const bearerToken =
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : null;
      const cookieHeader = req.headers.cookie ?? '';
      const cookieMatch = cookieHeader.match(/(?:^|;\s*)jxbidding_access_token=([^;]+)/);
      const cookieToken = cookieMatch?.[1] ? decodeURIComponent(cookieMatch[1]) : null;
      const token = bearerToken || cookieToken;
      if (!token) {
        return false;
      }
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { verify } = require('jsonwebtoken') as typeof import('jsonwebtoken');
      verify(token, this.configService.jwtSecret);
      return true;
    } catch {
      return false;
    }
  }

  private resolveBrowserlessHttpOrigin() {
    const browserlessOrigin = this.resolveBrowserlessOrigin();

    if (!browserlessOrigin) {
      return null;
    }

    return browserlessOrigin.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:');
  }

  private resolveBrowserlessOrigin() {
    const browserlessUrl = this.configService.browserlessUrl;

    if (!browserlessUrl) {
      return null;
    }

    const parsed = new URL(browserlessUrl);
    parsed.search = '';
    parsed.hash = '';

    return parsed.toString().replace(/\/$/, '');
  }

  private async resolveTargetId(client: BrowserlessViewerCdpSession) {
    const response = await client.send('Target.getTargetInfo');
    const targetInfo = response.targetInfo as { targetId?: unknown } | undefined;
    const targetId = typeof targetInfo?.targetId === 'string' ? targetInfo.targetId.trim() : '';

    if (!targetId) {
      throw new Error('Browserless target id is unavailable for the live viewer session');
    }

    return targetId;
  }

  private async primeInitialFrame(session: BrowserlessViewerSession) {
    if (session.latestFrame) {
      return;
    }

    try {
      const response = await session.cdpClient.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 70,
      });
      const base64Frame = typeof response.data === 'string' ? response.data : '';

      if (!base64Frame) {
        return;
      }

      session.latestFrame = Buffer.from(base64Frame, 'base64');
      session.latestFrameAtMs = Date.now();

      for (const statusResponse of session.statusSubscribers.values()) {
        try {
          this.writeStatusEvent(statusResponse, session.latestFrameAtMs);
        } catch {
          statusResponse.end();
        }
      }
    } catch (error) {
      this.logger.warn(
        `Failed to capture initial Browserless viewer frame: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  private async handleScreencastFrame(
    sessionId: string,
    payload: BrowserlessViewerScreencastFrame,
  ) {
    const session = this.sessions.get(sessionId);

    if (!session) {
      return;
    }

    if (payload.data) {
      const frame = Buffer.from(payload.data, 'base64');
      session.latestFrame = frame;
      session.latestFrameAtMs = Date.now();

      for (const [subscriberId, response] of session.streamSubscribers.entries()) {
        try {
          this.writeFrameChunk(response, frame);
        } catch {
          await this.removeStreamSubscriber(sessionId, subscriberId);
        }
      }

      for (const response of session.statusSubscribers.values()) {
        try {
          this.writeStatusEvent(response, session.latestFrameAtMs);
        } catch {
          response.end();
        }
      }
    }

    if (typeof payload.sessionId === 'number') {
      await session.cdpClient
        .send('Page.screencastFrameAck', { sessionId: payload.sessionId })
        .catch(() => undefined);
    }
  }

  private async ensureScreencastStarted(session: BrowserlessViewerSession) {
    if (session.screencastActive) {
      return;
    }

    await session.cdpClient.send('Page.enable');
    await session.cdpClient.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 70,
      everyNthFrame: 1,
      maxWidth: VIEWER_STREAM_MAX_WIDTH,
      maxHeight: VIEWER_STREAM_MAX_HEIGHT,
    });
    session.screencastActive = true;
  }

  private async stopScreencast(session: BrowserlessViewerSession) {
    if (!session.screencastActive) {
      return;
    }

    session.screencastActive = false;
    await session.cdpClient.send('Page.stopScreencast').catch(() => undefined);
  }

  private async removeStreamSubscriber(sessionId: string, subscriberId: string) {
    const session = this.sessions.get(sessionId);

    if (!session) {
      return;
    }

    session.streamSubscribers.delete(subscriberId);

    if (session.streamSubscribers.size === 0) {
      await this.stopScreencast(session);
    }
  }

  private detachScreencastListener(session: BrowserlessViewerSession) {
    if (typeof session.cdpClient.off === 'function') {
      session.cdpClient.off('Page.screencastFrame', session.onScreencastFrame);
      return;
    }

    if (typeof session.cdpClient.removeListener === 'function') {
      session.cdpClient.removeListener('Page.screencastFrame', session.onScreencastFrame);
    }
  }

  private prepareStreamResponse(res: ExpressResponse) {
    res.status(200);
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Content-Type', `multipart/x-mixed-replace; boundary=${VIEWER_STREAM_BOUNDARY}`);
    res.setHeader('X-Accel-Buffering', 'no');

    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }
  }

  private prepareStatusResponse(res: ExpressResponse) {
    res.status(200);
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('X-Accel-Buffering', 'no');

    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }
  }

  private writeFrameChunk(res: ExpressResponse, frame: Buffer) {
    res.write(`--${VIEWER_STREAM_BOUNDARY}\r\n`);
    res.write('Content-Type: image/jpeg\r\n');
    res.write(`Content-Length: ${frame.length}\r\n\r\n`);
    res.write(frame);
    res.write('\r\n');
  }

  private writeStatusEvent(res: ExpressResponse, latestFrameAtMs: number | null) {
    res.write(`data: ${JSON.stringify({ latestFrameAtMs })}\n\n`);
  }

  private async resolveBrowserlessDebuggerVersion() {
    if (!this.browserlessDebuggerVersionPromise) {
      this.browserlessDebuggerVersionPromise = this.fetchBrowserlessDebuggerVersion().catch(
        (error) => {
          this.browserlessDebuggerVersionPromise = null;
          throw error;
        },
      );
    }

    return this.browserlessDebuggerVersionPromise;
  }

  private async fetchBrowserlessDebuggerVersion() {
    const browserlessUrl = this.configService.browserlessUrl;

    if (!browserlessUrl) {
      throw new Error('Browserless URL is not configured');
    }

    const metadataUrl = new URL(browserlessUrl.replace(/^ws/i, 'http'));
    metadataUrl.pathname = '/json/version';
    metadataUrl.search = '';
    metadataUrl.hash = '';
    metadataUrl.searchParams.set('token', this.configService.browserlessToken);

    const response = await fetch(metadataUrl, {
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Browserless metadata request failed with ${response.status}`);
    }

    const payload = (await response.json()) as { 'Debugger-Version'?: unknown };
    const debuggerVersion =
      typeof payload['Debugger-Version'] === 'string' ? payload['Debugger-Version'].trim() : '';

    if (!debuggerVersion) {
      throw new Error('Browserless metadata did not include Debugger-Version');
    }

    return debuggerVersion;
  }
}
