import type { Browser, CookieParam, Page } from 'puppeteer';

import type { AppConfigService } from '../../../config/app-config.service';
import type {
  AuctionAutomationAccount,
  AuctionAccountsService,
  AuctionSessionState,
} from '../auction-accounts.service';
import { launchCopartBrowser } from './copart-browser-launcher';
import type { CopartBrowserLauncherContext } from './copart-browser-launcher';
import {
  formatCookieForExtensionSchema,
  normalizeStoredCookieForPuppeteer,
} from './copart-cookies';
import { randomDelay } from './copart-delay';
import { resetCopartPageState, waitForPostLoginState } from './copart-page-actions';

export type AuthenticatedCopartSession = {
  browser: Browser;
  page: Page;
  usedCachedSession: boolean;
  cookieExpiresAt: string | null;
};

export interface CopartAuthenticatedSessionContext {
  configService: AppConfigService;
  auctionAccountsService: Pick<AuctionAccountsService, 'loadSessionState' | 'saveSessionState'>;
  sessionTtlMs: number;
  defaultUserAgent: string;
  resolveBrowserExecutablePath(): string | undefined;
  browserLauncherContext(): CopartBrowserLauncherContext;
  createConfiguredPage(
    browser: Browser,
    options: { viewportWidth?: number; viewportHeight?: number; userAgent?: string },
  ): Promise<Page>;
  safeGoto(page: Page, url: string, options: Record<string, unknown>): Promise<unknown>;
  safeGotoWithAuctionDashboardFallback(
    page: Page,
    targetUrl: string,
    options: Record<string, unknown>,
  ): Promise<string>;
  hasReachedAuthenticatedState(
    page: Page,
    options: {
      loginUrl: string;
      dashboardUrl: string;
      usernameSelectors: string[];
      passwordSelectors: string[];
    },
  ): Promise<boolean>;
  waitForLoginSurface(
    page: Page,
    options: {
      usernameSelectors: string[];
      passwordSelectors: string[];
      loginButtonSelectors: string[];
      cookieButtonSelectors: string[];
    },
  ): Promise<{
    usernameSelector: string;
    passwordSelector: string;
    loginButtonSelector: string;
  }>;
  simulateHumanTyping(page: Page, selector: string, text: string): Promise<void>;
  acceptCopartCookieConsent(page: Page): Promise<void>;
}

export async function createAuthenticatedSession(
  context: CopartAuthenticatedSessionContext,
  account: AuctionAutomationAccount,
  options: {
    isVerification?: boolean;
    requireBrowserless?: boolean;
    targetUrl?: string;
    linkedByUser?: { id: string; email: string };
  } = {},
): Promise<AuthenticatedCopartSession> {
  const targetLoginUrl = context.configService.copartLoginUrl;
  const dashboardUrl = context.configService.copartDashboardUrl;
  const userAgent = context.configService.scraperUserAgent || context.defaultUserAgent;
  const usernameSelectors = context.configService.scraperUsernameSelectors;
  const passwordSelectors = context.configService.scraperPasswordSelectors;
  const loginButtonSelectors = context.configService.scraperLoginButtonSelectors;
  const cookieButtonSelectors = context.configService.scraperCookieButtonSelectors;
  const executablePath = context.resolveBrowserExecutablePath();

  const viewportWidth = Math.floor(Math.random() * (1920 - 1366 + 1)) + 1366;
  const viewportHeight = Math.floor(Math.random() * (1080 - 768 + 1)) + 768;
  const browser = await launchCopartBrowser(
    context.browserLauncherContext(),
    executablePath,
    viewportWidth,
    viewportHeight,
    {
      dealerId: account.dealerId,
      requireBrowserless: options.requireBrowserless,
    },
  );
  const page = await context.createConfiguredPage(browser, {
    viewportWidth,
    viewportHeight,
    userAgent,
  });

  let usedCachedSession = false;
  let cookieExpiresAt: string | null = null;
  const browserlessSession = options.requireBrowserless;
  const sessionReadyWaitUntil = browserlessSession ? 'domcontentloaded' : 'networkidle2';
  const cachedSessionValidationUrl = dashboardUrl;
  const authenticatedLandingUrl =
    browserlessSession && options.targetUrl ? options.targetUrl : dashboardUrl;

  const savedSession = await context.auctionAccountsService.loadSessionState(account.id);
  if (savedSession && savedSession.cookies.length > 0 && !options.isVerification) {
    usedCachedSession = true;
    cookieExpiresAt = savedSession.expiresAt;
    await page.setCookie(
      ...savedSession.cookies.map((cookie) => normalizeStoredCookieForPuppeteer(cookie)),
    );
    await context.safeGoto(page, cachedSessionValidationUrl, {
      waitUntil: sessionReadyWaitUntil,
      timeout: 60000,
    });

    const loggedIn = await context.hasReachedAuthenticatedState(page, {
      loginUrl: targetLoginUrl,
      dashboardUrl,
      usernameSelectors,
      passwordSelectors,
    });

    if (!loggedIn) {
      usedCachedSession = false;
      cookieExpiresAt = null;
      await resetCopartPageState(page);
    } else if (authenticatedLandingUrl !== cachedSessionValidationUrl) {
      await context.safeGotoWithAuctionDashboardFallback(page, authenticatedLandingUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
    }
  }

  if (!usedCachedSession) {
    await context.safeGoto(page, targetLoginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

    const { usernameSelector, passwordSelector, loginButtonSelector } =
      await context.waitForLoginSurface(page, {
        usernameSelectors,
        passwordSelectors,
        loginButtonSelectors,
        cookieButtonSelectors,
      });

    await context.simulateHumanTyping(page, usernameSelector, account.email);
    await randomDelay(800, 1500);
    await context.simulateHumanTyping(page, passwordSelector, account.password);
    await randomDelay(500, 1200);
    await page.click(loginButtonSelector);

    await waitForPostLoginState(page, options.isVerification);

    const loggedIn = await context.hasReachedAuthenticatedState(page, {
      loginUrl: targetLoginUrl,
      dashboardUrl,
      usernameSelectors,
      passwordSelectors,
    });

    if (!loggedIn) {
      throw new Error(
        'Login did not reach an authenticated state. Check the stored credentials or Copart verification requirements.',
      );
    }

    await context.acceptCopartCookieConsent(page);
    cookieExpiresAt = new Date(Date.now() + context.sessionTtlMs).toISOString();
    await context.auctionAccountsService.saveSessionState(
      account.id,
      {
        savedAt: new Date().toISOString(),
        expiresAt: cookieExpiresAt,
        cookies: (await page.cookies()).map((cookie: CookieParam) =>
          formatCookieForExtensionSchema(cookie),
        ),
        ...(options.linkedByUser
          ? {
              linkedByUserId: options.linkedByUser.id,
              linkedByUserEmail: options.linkedByUser.email,
              linkedAt: new Date().toISOString(),
            }
          : {}),
        copartEmail: account.email,
      } satisfies AuctionSessionState,
      {
        copartEmail: account.email,
        copartPassword: account.password,
        linkedByUserId: options.linkedByUser?.id,
        linkedByUserEmail: options.linkedByUser?.email,
      },
    );
    await context.safeGotoWithAuctionDashboardFallback(page, authenticatedLandingUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
  }

  await context.acceptCopartCookieConsent(page);

  if (browserlessSession) {
    await randomDelay(250, usedCachedSession ? 500 : 900);
  } else {
    await randomDelay(2500, 4000);
  }

  return {
    browser,
    page,
    usedCachedSession,
    cookieExpiresAt,
  };
}
