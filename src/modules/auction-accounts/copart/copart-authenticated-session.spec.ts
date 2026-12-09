import { AuctionPlatform } from '@prisma/client';

import {
  createAuthenticatedSession,
  CopartAuthenticatedSessionContext,
} from './copart-authenticated-session';
import { launchCopartBrowser } from './copart-browser-launcher';
import { resetCopartPageState, waitForPostLoginState } from './copart-page-actions';

jest.mock('./copart-browser-launcher', () => ({ launchCopartBrowser: jest.fn() }));
jest.mock('./copart-delay', () => ({ randomDelay: jest.fn().mockResolvedValue(undefined) }));
jest.mock('./copart-page-actions', () => ({
  resetCopartPageState: jest.fn().mockResolvedValue(undefined),
  waitForPostLoginState: jest.fn().mockResolvedValue(undefined),
}));

type MockedContext = CopartAuthenticatedSessionContext & {
  auctionAccountsService: {
    loadSessionState: jest.Mock;
    saveSessionState: jest.Mock;
  };
  safeGoto: jest.Mock;
  safeGotoWithAuctionDashboardFallback: jest.Mock;
  hasReachedAuthenticatedState: jest.Mock;
  simulateHumanTyping: jest.Mock;
};

const account = {
  id: 'account-1',
  dealerId: 'dealer-1',
  platform: AuctionPlatform.copart,
  status: 'connected',
  email: 'broker@example.com',
  password: 'secret',
};

function createPage() {
  return {
    setCookie: jest.fn().mockResolvedValue(undefined),
    cookies: jest.fn().mockResolvedValue([]),
    click: jest.fn().mockResolvedValue(undefined),
  };
}

function createContext(overrides: Record<string, unknown> = {}) {
  const page = createPage();
  const context = {
    configService: {
      copartLoginUrl: 'https://www.copart.com/login',
      copartDashboardUrl: 'https://www.copart.com/auctionDashboard',
      scraperUserAgent: 'agent',
      scraperUsernameSelectors: ['#username'],
      scraperPasswordSelectors: ['#password'],
      scraperLoginButtonSelectors: ['#login'],
      scraperCookieButtonSelectors: ['#cookies'],
    } as never,
    auctionAccountsService: {
      loadSessionState: jest.fn().mockResolvedValue(null),
      saveSessionState: jest.fn().mockResolvedValue(undefined),
    },
    sessionTtlMs: 60_000,
    defaultUserAgent: 'default-agent',
    resolveBrowserExecutablePath: () => undefined,
    browserLauncherContext: () => ({}) as never,
    createConfiguredPage: jest.fn().mockResolvedValue(page),
    safeGoto: jest.fn().mockResolvedValue(undefined),
    safeGotoWithAuctionDashboardFallback: jest.fn().mockResolvedValue(undefined),
    hasReachedAuthenticatedState: jest.fn().mockResolvedValue(true),
    waitForLoginSurface: jest.fn().mockResolvedValue({
      usernameSelector: '#username',
      passwordSelector: '#password',
      loginButtonSelector: '#login',
    }),
    simulateHumanTyping: jest.fn().mockResolvedValue(undefined),
    acceptCopartCookieConsent: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };

  return { context: context as unknown as MockedContext, page };
}

describe('createAuthenticatedSession', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reuses a saved session that is still authenticated', async () => {
    const { context } = createContext();
    (launchCopartBrowser as jest.Mock).mockResolvedValue({ close: jest.fn() });
    context.auctionAccountsService.loadSessionState.mockResolvedValue({
      cookies: [{ name: 'session', value: 'abc', domain: '.copart.com' }],
      expiresAt: '2026-08-06T01:00:00.000Z',
    });

    const session = await createAuthenticatedSession(context, account);

    expect(session.usedCachedSession).toBe(true);
    expect(session.cookieExpiresAt).toBe('2026-08-06T01:00:00.000Z');
    expect(context.safeGoto).toHaveBeenCalledWith(
      expect.anything(),
      'https://www.copart.com/auctionDashboard',
      expect.objectContaining({ waitUntil: 'networkidle2' }),
    );
    expect(context.auctionAccountsService.saveSessionState).not.toHaveBeenCalled();
  });

  it('falls back to a fresh login when the cached session is invalid', async () => {
    const { context, page } = createContext({
      hasReachedAuthenticatedState: jest.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
    });
    (launchCopartBrowser as jest.Mock).mockResolvedValue({ close: jest.fn() });
    context.auctionAccountsService.loadSessionState.mockResolvedValue({
      cookies: [{ name: 'session', value: 'expired', domain: '.copart.com' }],
      expiresAt: '2026-01-01T00:00:00.000Z',
    });

    const before = Date.now();
    const session = await createAuthenticatedSession(context, account, {
      linkedByUser: { id: 'user-1', email: 'user@example.com' },
    });

    expect(resetCopartPageState).toHaveBeenCalled();
    expect(session.usedCachedSession).toBe(false);
    expect(context.simulateHumanTyping).toHaveBeenCalledWith(
      page,
      '#username',
      'broker@example.com',
    );
    expect(context.simulateHumanTyping).toHaveBeenCalledWith(page, '#password', 'secret');
    expect(page.click).toHaveBeenCalledWith('#login');
    expect(waitForPostLoginState).toHaveBeenCalled();
    expect(context.auctionAccountsService.saveSessionState).toHaveBeenCalledWith(
      'account-1',
      expect.objectContaining({
        copartEmail: 'broker@example.com',
        linkedByUserId: 'user-1',
        linkedByUserEmail: 'user@example.com',
      }),
      expect.objectContaining({
        copartEmail: 'broker@example.com',
        copartPassword: 'secret',
        linkedByUserId: 'user-1',
      }),
    );
    const savedExpiry = Date.parse(session.cookieExpiresAt as string);
    expect(savedExpiry).toBeGreaterThanOrEqual(before + 60_000);
  });

  it('throws when the login never reaches an authenticated state', async () => {
    const { context } = createContext({
      hasReachedAuthenticatedState: jest.fn().mockResolvedValue(false),
    });
    (launchCopartBrowser as jest.Mock).mockResolvedValue({ close: jest.fn() });

    await expect(createAuthenticatedSession(context, account)).rejects.toThrow(
      'Login did not reach an authenticated state',
    );
    expect(context.auctionAccountsService.saveSessionState).not.toHaveBeenCalled();
  });

  it('ignores the cached session during verification runs', async () => {
    const { context, page } = createContext();
    (launchCopartBrowser as jest.Mock).mockResolvedValue({ close: jest.fn() });
    context.auctionAccountsService.loadSessionState.mockResolvedValue({
      cookies: [{ name: 'session', value: 'abc', domain: '.copart.com' }],
      expiresAt: '2026-08-06T01:00:00.000Z',
    });

    const session = await createAuthenticatedSession(context, account, { isVerification: true });

    expect(session.usedCachedSession).toBe(false);
    expect(page.setCookie).not.toHaveBeenCalled();
  });

  it('lands on the requested target for browserless sessions', async () => {
    const { context } = createContext();
    (launchCopartBrowser as jest.Mock).mockResolvedValue({ close: jest.fn() });
    context.auctionAccountsService.loadSessionState.mockResolvedValue({
      cookies: [{ name: 'session', value: 'abc', domain: '.copart.com' }],
      expiresAt: '2026-08-06T01:00:00.000Z',
    });

    await createAuthenticatedSession(context, account, {
      requireBrowserless: true,
      targetUrl: 'https://www.copart.com/lot/74029845',
    });

    expect(context.safeGotoWithAuctionDashboardFallback).toHaveBeenCalledWith(
      expect.anything(),
      'https://www.copart.com/lot/74029845',
      expect.objectContaining({ waitUntil: 'domcontentloaded' }),
    );
  });
});
