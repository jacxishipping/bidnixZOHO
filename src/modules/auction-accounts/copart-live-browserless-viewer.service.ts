import { randomUUID } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { IncomingMessage } from 'http';
import type { ServerResponse } from 'http';
import type { Duplex } from 'stream';
import * as httpProxy from 'http-proxy';

import { AppConfigService } from '../../config/app-config.service';

const VIEWER_SESSION_TTL_MS = 15 * 60 * 1000;
const VIEWER_HTTP_PATH_PREFIX = '/api/auction-accounts/copart-live/browserless-viewer/';
const VIEWER_WS_PATH_PREFIX = '/api/auction-accounts/copart-live/browserless-viewer-ws/';

type BrowserlessViewerSession = {
  id: string;
  accountId: string;
  browser: { close: () => Promise<void> | void };
  targetId: string;
  debuggerVersion: string;
  expiresAtMs: number;
};

type CreateBrowserlessViewerSessionInput = {
  accountId: string;
  browser: { close: () => Promise<void> | void };
  page: {
    createCDPSession: () => Promise<{
      send: (method: string) => Promise<{ targetInfo?: { targetId?: string } }>;
      detach?: () => Promise<void>;
    }>;
  };
  cookieExpiresAt: string | null;
};

export type BrowserlessViewerSessionResult = {
  viewerSessionId: string;
  viewerDevtoolsPath: string;
  viewerWebSocketPath: string;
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
      this.logger.warn(`Browserless viewer HTTP proxy failed: ${error instanceof Error ? error.message : error}`);

      if (res && 'headersSent' in res && !res.headersSent) {
        (res as ServerResponse).writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      }

      if (res && 'end' in res) {
        (res as ServerResponse).end('Browserless viewer proxy failed');
      }
    });

    this.wsProxy.on('error', (error, _req, socket) => {
      this.logger.warn(`Browserless viewer websocket proxy failed: ${error instanceof Error ? error.message : error}`);

      if (socket && 'writable' in socket && socket.writable) {
        try {
          socket.end();
        } catch {
          // ignore close failures
        }
      }
    });
  }

  async createSession(input: CreateBrowserlessViewerSessionInput): Promise<BrowserlessViewerSessionResult> {
    this.cleanupExpiredSessions();

    const targetId = await this.resolveTargetId(input.page);
    const debuggerVersion = await this.resolveBrowserlessDebuggerVersion();
    const viewerSessionId = randomUUID();

    this.sessions.set(viewerSessionId, {
      id: viewerSessionId,
      accountId: input.accountId,
      browser: input.browser,
      targetId,
      debuggerVersion,
      expiresAtMs: this.normalizeSessionExpiry(input.cookieExpiresAt),
    });

    return {
      viewerSessionId,
      viewerDevtoolsPath: `${VIEWER_HTTP_PATH_PREFIX}${viewerSessionId}/devtools/inspector.html`,
      viewerWebSocketPath: `${VIEWER_WS_PATH_PREFIX}${viewerSessionId}`,
      viewerDebuggerVersion: debuggerVersion,
    };
  }

  handleRequest(req: IncomingMessage, res: ServerResponse) {
    const requestUrl = this.parseIncomingUrl(req);

    if (!requestUrl || !requestUrl.pathname.startsWith(VIEWER_HTTP_PATH_PREFIX)) {
      return false;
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
    const upstreamViewerPath = !normalizedPath || normalizedPath === 'devtools'
      ? 'devtools/inspector.html'
      : normalizedPath;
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
      void this.disposeSession(sessionId, session);
      return null;
    }

    return session;
  }

  private cleanupExpiredSessions() {
    const now = Date.now();

    for (const [sessionId, session] of this.sessions.entries()) {
      if (session.expiresAtMs <= now) {
        void this.disposeSession(sessionId, session);
      }
    }
  }

  private async disposeSession(sessionId: string, session: BrowserlessViewerSession) {
    this.sessions.delete(sessionId);

    try {
      await session.browser.close();
    } catch (error) {
      this.logger.warn(`Failed to close expired Browserless viewer session ${sessionId}: ${error instanceof Error ? error.message : error}`);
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

  private resolveBrowserlessHttpOrigin() {
    return this.resolveBrowserlessOrigin();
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

  private async resolveTargetId(page: CreateBrowserlessViewerSessionInput['page']) {
    const client = await page.createCDPSession();

    try {
      const response = await client.send('Target.getTargetInfo');
      const targetId = response.targetInfo?.targetId?.trim();

      if (!targetId) {
        throw new Error('Browserless target id is unavailable for the live viewer session');
      }

      return targetId;
    } finally {
      if (typeof client.detach === 'function') {
        await client.detach().catch(() => undefined);
      }
    }
  }

  private async resolveBrowserlessDebuggerVersion() {
    if (!this.browserlessDebuggerVersionPromise) {
      this.browserlessDebuggerVersionPromise = this.fetchBrowserlessDebuggerVersion().catch((error) => {
        this.browserlessDebuggerVersionPromise = null;
        throw error;
      });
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

    const payload = await response.json() as { 'Debugger-Version'?: unknown };
    const debuggerVersion = typeof payload['Debugger-Version'] === 'string' ? payload['Debugger-Version'].trim() : '';

    if (!debuggerVersion) {
      throw new Error('Browserless metadata did not include Debugger-Version');
    }

    return debuggerVersion;
  }
}