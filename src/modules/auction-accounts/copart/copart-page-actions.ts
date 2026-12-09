import type { Page } from 'puppeteer';

export const LOGIN_SUCCESS_SELECTOR = 'button[data-uname="userMenuDropdown"]';
export const ERROR_SCREENSHOT_PREFIX = 'error-copart';

const COPART_BID_AMOUNT_PATTERNS = ['max bid', 'bid amount', 'your bid', 'pre-bid', 'my bid'];
const COPART_BID_SUCCESS_PATTERNS = [
  'your bid has been placed',
  'bid placed',
  'pre-bid submitted',
  'you are winning',
  'current bid',
];
const COPART_BID_ERROR_PATTERNS = [
  'invalid bid',
  'minimum bid',
  'enter a valid',
  'unable to place bid',
  'not eligible',
  'error',
];

export async function resetCopartPageState(page: Page) {
  const existingCookies = await page.cookies().catch(() => []);

  if (existingCookies.length > 0) {
    await page.deleteCookie(...existingCookies).catch(() => undefined);
  }

  await page
    .evaluate(async () => {
      try {
        window.localStorage?.clear();
        window.sessionStorage?.clear();
      } catch {
        // Ignore storage access failures while resetting Copart state.
      }

      if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') {
        return;
      }

      try {
        const databases = await indexedDB.databases();
        await Promise.all(
          databases
            .map((entry) => entry.name)
            .filter((name): name is string => Boolean(name))
            .map(
              (name) =>
                new Promise<void>((resolve) => {
                  const request = indexedDB.deleteDatabase(name);
                  request.onsuccess = () => resolve();
                  request.onerror = () => resolve();
                  request.onblocked = () => resolve();
                }),
            ),
        );
      } catch {
        // Ignore IndexedDB cleanup failures while resetting Copart state.
      }
    })
    .catch(() => undefined);

  await page.goto('about:blank', { waitUntil: 'load', timeout: 15000 }).catch(() => undefined);
}

export async function resolvePreferredCopartAuctionUrl(page: Page, targetUrl: string) {
  if (targetUrl.includes('/auctionWidget/')) {
    return targetUrl;
  }

  try {
    const parsedTargetUrl = new URL(targetUrl);

    if (parsedTargetUrl.hostname.toLowerCase() === 'g2auction.copart.com') {
      return parsedTargetUrl.toString();
    }
  } catch {
    // Keep evaluating page-derived fallback when target URL cannot be parsed.
  }

  try {
    const widgetUrl = await page.evaluate(() => {
      const candidates = Array.from(
        document.querySelectorAll('iframe[src*="/auctionWidget/"], a[href*="/auctionWidget/"]'),
      )
        .map((element) => {
          if (element instanceof HTMLIFrameElement) {
            return element.src;
          }

          if (element instanceof HTMLAnchorElement) {
            return element.href;
          }

          return null;
        })
        .filter((value): value is string => Boolean(value));

      return candidates[0] ?? null;
    });

    if (typeof widgetUrl === 'string' && widgetUrl.trim().length > 0) {
      return widgetUrl;
    }
  } catch {
    // Keep the requested target when the widget cannot be resolved from the page.
  }

  return targetUrl;
}

export async function findFirstVisibleSelector(
  page: Page,
  selectors: string[],
  timeout = 5000,
): Promise<string> {
  for (const selector of selectors) {
    try {
      await page.waitForSelector(selector, { visible: true, timeout });
      return selector;
    } catch {
      continue;
    }
  }

  throw new Error(`None of the selectors matched: ${selectors.join(' | ')}`);
}

export async function clickButtonByText(page: Page, patterns: string[]): Promise<boolean> {
  return page.evaluate((inputPatterns: string[]) => {
    const normalizedPatterns = inputPatterns.map((pattern) => pattern.toLowerCase());
    const elements = Array.from(
      document.querySelectorAll(
        'button, a, [role="button"], input[type="submit"], input[type="button"]',
      ),
    );

    const candidate = elements.find((element) => {
      const htmlElement = element as HTMLElement;
      const style = window.getComputedStyle(htmlElement);
      const visible =
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        htmlElement.offsetParent !== null;

      if (!visible) {
        return false;
      }

      const haystack = [
        htmlElement.innerText,
        htmlElement.textContent,
        htmlElement.getAttribute('aria-label'),
        htmlElement.getAttribute('title'),
        htmlElement.getAttribute('value'),
        htmlElement.getAttribute('data-uname'),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return normalizedPatterns.some((pattern) => haystack.includes(pattern));
    });

    if (!candidate) {
      return false;
    }

    (candidate as HTMLElement).click();
    return true;
  }, patterns);
}

export async function fillBidAmountField(page: Page, amount: number): Promise<boolean> {
  return page.evaluate(
    (inputPatterns: string[], numericAmount: number) => {
      const patterns = inputPatterns.map((pattern) => pattern.toLowerCase());
      const inputs = Array.from(document.querySelectorAll('input, textarea'));

      const candidate = inputs.find((element) => {
        const htmlElement = element as HTMLInputElement | HTMLTextAreaElement;
        const style = window.getComputedStyle(htmlElement);
        const visible =
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          (htmlElement as HTMLElement).offsetParent !== null;

        if (!visible || htmlElement.disabled || htmlElement.readOnly) {
          return false;
        }

        const haystack = [
          htmlElement.name,
          htmlElement.id,
          htmlElement.placeholder,
          htmlElement.getAttribute('aria-label'),
          htmlElement.getAttribute('data-uname'),
          htmlElement.getAttribute('title'),
          htmlElement.type,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return (
          patterns.some((pattern) => haystack.includes(pattern)) ||
          (htmlElement.type === 'number' && haystack.includes('bid')) ||
          haystack.includes('max') ||
          haystack.includes('prebid')
        );
      });

      if (!candidate) {
        return false;
      }

      const input = candidate as HTMLInputElement | HTMLTextAreaElement;
      const value = String(numericAmount);
      input.focus();
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      input.blur();
      return true;
    },
    COPART_BID_AMOUNT_PATTERNS,
    amount,
  );
}

export async function readBidSubmissionOutcome(
  page: Page,
): Promise<'success' | 'error' | 'unknown'> {
  return page.evaluate(
    (successPatterns: string[], errorPatterns: string[]) => {
      const text = (document.body.innerText || '').replace(/\s+/g, ' ').toLowerCase();

      if (errorPatterns.some((pattern) => text.includes(pattern))) {
        return 'error';
      }

      if (successPatterns.some((pattern) => text.includes(pattern))) {
        return 'success';
      }

      return 'unknown';
    },
    COPART_BID_SUCCESS_PATTERNS,
    COPART_BID_ERROR_PATTERNS,
  );
}

export async function safeCaptureScreenshot(page: Page | null | undefined, filePath: string) {
  if (!page || page.isClosed()) {
    return;
  }

  try {
    await page.screenshot({ path: filePath, fullPage: true });
  } catch {
    return;
  }
}

export async function waitForPostLoginState(page: Page, isVerification?: boolean) {
  try {
    const waitTimeout = isVerification ? 120000 : 30000;
    await Promise.race([
      page.waitForNavigation({ waitUntil: 'networkidle2', timeout: waitTimeout }),
      page.waitForSelector(LOGIN_SUCCESS_SELECTOR, { timeout: waitTimeout }),
    ]);
  } catch {
    return;
  }
}
