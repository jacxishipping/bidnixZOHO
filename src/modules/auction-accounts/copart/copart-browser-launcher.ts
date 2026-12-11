import { InternalServerErrorException } from '@nestjs/common';
import puppeteer from 'puppeteer';
import type { Browser } from 'puppeteer';
import { describeBrowserlessError } from './copart-browserless';

const BROWSERLESS_RETRY_DELAYS_MS = [1000, 2000, 5000] as const;

export type CopartBrowserlessCapacity = {
  acquire(dealerId: string): Promise<() => Promise<void>>;
  recordRateLimit(dealerId: string): Promise<void>;
};

export type CopartBrowserLauncherConfig = {
  browserlessUrl?: string | null;
  browserlessTimeoutMs: number;
  browserlessBlockAdsEnabled: boolean;
  browserlessStealthEnabled: boolean;
  browserlessAppendQueryParams?: boolean;
  scraperHeadless: boolean;
  proxyServer?: string | null;
  useProxy: boolean;
};

export type CopartBrowserLauncherContext = {
  logger: { log(message: string): void; warn(message: string): void };
  config: CopartBrowserLauncherConfig;
  browserlessCapacity: CopartBrowserlessCapacity;
  resolveBrowserlessTokenCandidates(): string[];
  releaseBrowserlessCapacityWhenClosed(
    browser: Browser,
    releaseCapacity: () => Promise<void>,
  ): Browser;
  isBrowserlessRateLimitError(error: unknown): boolean;
  isBrowserlessAuthError(error: unknown): boolean;
};

export async function launchCopartBrowser(
  context: CopartBrowserLauncherContext,
  executablePath: string | undefined,
  viewportWidth: number,
  viewportHeight: number,
  options: { dealerId?: string; requireBrowserless?: boolean } = {},
): Promise<Browser> {
  // Prefer Browserless remote connection if configured
  const browserlessUrl = context.config.browserlessUrl;
  const useProxy = context.config.useProxy;
  const proxyServer = context.config.proxyServer;
  const proxyArgs = useProxy && proxyServer ? [`--proxy-server=${proxyServer}`] : [];
  let browserlessError: unknown;
  const releaseCapacity =
    browserlessUrl && options.requireBrowserless && options.dealerId
      ? await context.browserlessCapacity.acquire(options.dealerId)
      : null;

  if (browserlessUrl) {
    const launchArgs = [`--window-size=${viewportWidth},${viewportHeight}`, ...proxyArgs];
    const launchOptions: { args: string[]; stealth?: boolean } = { args: launchArgs };
    const puppeteerCore = await import('puppeteer-core');
    // Some CDP providers reject Browserless-specific query parameters, so they can be disabled.
    const appendQueryParams = context.config.browserlessAppendQueryParams !== false;
    const tokenCandidates = appendQueryParams ? context.resolveBrowserlessTokenCandidates() : [];

    if (tokenCandidates.length === 0) {
      tokenCandidates.push('');
    }

    for (let tokenIndex = 0; tokenIndex < tokenCandidates.length; tokenIndex += 1) {
      const token = tokenCandidates[tokenIndex];
      const wsUrl = new URL(browserlessUrl);

      if (appendQueryParams) {
        if (token) {
          wsUrl.searchParams.set('token', token);
        } else {
          wsUrl.searchParams.delete('token');
        }

        wsUrl.searchParams.set('timeout', String(context.config.browserlessTimeoutMs));

        if (context.config.browserlessBlockAdsEnabled) {
          wsUrl.searchParams.set('blockAds', 'true');
        }

        if (context.config.browserlessStealthEnabled) {
          launchOptions.stealth = true;
        }
      }

      wsUrl.searchParams.set('launch', JSON.stringify(launchOptions));

      const wsEndpoint = wsUrl.toString();
      let candidateError: unknown;

      for (let attempt = 0; attempt <= BROWSERLESS_RETRY_DELAYS_MS.length; attempt += 1) {
        try {
          const browser = await puppeteerCore.default.connect({ browserWSEndpoint: wsEndpoint });
          context.logger.log(
            `Connected to Browserless remote browser${proxyArgs.length ? ' (with proxy)' : ''}`,
          );
          return releaseCapacity
            ? context.releaseBrowserlessCapacityWhenClosed(browser, releaseCapacity)
            : browser;
        } catch (error) {
          browserlessError = error;
          candidateError = error;
          const errorMessage = describeBrowserlessError(error);

          if (
            context.isBrowserlessRateLimitError(error) &&
            attempt < BROWSERLESS_RETRY_DELAYS_MS.length
          ) {
            if (options.dealerId)
              await context.browserlessCapacity.recordRateLimit(options.dealerId);
            const delayMs = BROWSERLESS_RETRY_DELAYS_MS[attempt];
            context.logger.warn(
              `Browserless rejected the session with 429 on attempt ${attempt + 1}. Retrying in ${delayMs}ms: ${errorMessage}`,
            );
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }

          context.logger.warn(
            `Browserless connection failed, falling back to local browser: ${errorMessage}`,
          );
          break;
        }
      }

      if (
        candidateError &&
        context.isBrowserlessAuthError(candidateError) &&
        tokenIndex < tokenCandidates.length - 1
      ) {
        context.logger.warn(
          `Browserless authentication failed with token candidate ${tokenIndex + 1}/${tokenCandidates.length}. Retrying with alternate token source.`,
        );
        continue;
      }

      break;
    }

    await releaseCapacity?.();

    if (options.requireBrowserless && browserlessError) {
      if (context.isBrowserlessRateLimitError(browserlessError)) {
        throw new InternalServerErrorException(
          'Browserless is at capacity for the live viewer. Wait for a current viewer to finish or increase Browserless concurrency.',
        );
      }

      if (context.isBrowserlessAuthError(browserlessError)) {
        throw new InternalServerErrorException(
          `Browserless live viewer connection failed with authentication error. Verify BROWSERLESS_TOKEN on backend matches TOKEN on the Browserless service. ${describeBrowserlessError(browserlessError)}`,
        );
      }

      throw new InternalServerErrorException(
        `Browserless live viewer connection failed. ${describeBrowserlessError(browserlessError)}`,
      );
    }
  }

  if (options.requireBrowserless) {
    throw new InternalServerErrorException(
      'Browserless live viewer is unavailable because BROWSERLESS_URL is not configured.',
    );
  }

  // Fallback to local Puppeteer
  try {
    return await puppeteer.launch({
      headless: context.config.scraperHeadless,
      ...(executablePath ? { executablePath } : {}),
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        `--window-size=${viewportWidth},${viewportHeight}`,
        ...proxyArgs,
      ],
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Could not find Chrome')) {
      if (browserlessUrl && browserlessError) {
        if (context.isBrowserlessRateLimitError(browserlessError)) {
          throw new InternalServerErrorException(
            'Browserless is at capacity and no local browser executable is available. Increase Browserless concurrency, wait for current sessions to finish, or set SCRAPER_EXECUTABLE_PATH for local fallback.',
          );
        }

        if (context.isBrowserlessAuthError(browserlessError)) {
          throw new InternalServerErrorException(
            `Browserless authentication failed and no local browser executable was found. Verify BROWSERLESS_TOKEN on backend matches TOKEN on the Browserless service. ${describeBrowserlessError(browserlessError)}`,
          );
        }

        throw new InternalServerErrorException(
          `Browserless connection failed and no local browser executable was found. ${describeBrowserlessError(browserlessError)}`,
        );
      }

      throw new InternalServerErrorException(
        'No supported browser executable was found. Set BROWSERLESS_URL for remote browser or SCRAPER_EXECUTABLE_PATH for local.',
      );
    }

    throw error;
  }
}
