import type { Page } from 'puppeteer';
import {
  clickButtonByText,
  fillBidAmountField,
  findFirstVisibleSelector,
  LOGIN_SUCCESS_SELECTOR,
  readBidSubmissionOutcome,
  resetCopartPageState,
  resolvePreferredCopartAuctionUrl,
  safeCaptureScreenshot,
  waitForPostLoginState,
} from './copart-page-actions';

const mockPage = <T extends object>(page: T): T & Page => page as T & Page;

describe('resetCopartPageState', () => {
  it('deletes cookies and navigates to a blank page', async () => {
    const cookies = [{ name: 'a' }, { name: 'b' }];
    const page = mockPage({
      cookies: jest.fn().mockResolvedValue(cookies),
      deleteCookie: jest.fn().mockResolvedValue(undefined),
      evaluate: jest.fn().mockResolvedValue(undefined),
      goto: jest.fn().mockResolvedValue(undefined),
    });

    await resetCopartPageState(page);

    expect(page.deleteCookie).toHaveBeenCalledWith(...cookies);
    expect(page.goto).toHaveBeenCalledWith('about:blank', {
      waitUntil: 'load',
      timeout: 15000,
    });
  });

  it('swallows cookie and navigation failures', async () => {
    const page = mockPage({
      cookies: jest.fn().mockRejectedValue(new Error('no cookies')),
      deleteCookie: jest.fn(),
      evaluate: jest.fn().mockRejectedValue(new Error('no evaluate')),
      goto: jest.fn().mockRejectedValue(new Error('no navigation')),
    });

    await expect(resetCopartPageState(page)).resolves.toBeUndefined();
    expect(page.deleteCookie).not.toHaveBeenCalled();
  });
});

describe('resolvePreferredCopartAuctionUrl', () => {
  it('returns auction widget targets unchanged', async () => {
    const page = mockPage({ evaluate: jest.fn() });

    await expect(
      resolvePreferredCopartAuctionUrl(page, 'https://www.copart.com/auctionWidget/123'),
    ).resolves.toBe('https://www.copart.com/auctionWidget/123');
    expect(page.evaluate).not.toHaveBeenCalled();
  });

  it('keeps g2 auction URLs as parsed URLs', async () => {
    const page = mockPage({ evaluate: jest.fn() });

    await expect(
      resolvePreferredCopartAuctionUrl(
        page,
        'https://g2auction.copart.com/g2/auctions.html?auctionId=881&lane=A',
      ),
    ).resolves.toBe('https://g2auction.copart.com/g2/auctions.html?auctionId=881&lane=A');
  });

  it('prefers a widget URL found on the page', async () => {
    const page = mockPage({
      evaluate: jest.fn().mockResolvedValue('https://www.copart.com/auctionWidget/999'),
    });

    await expect(
      resolvePreferredCopartAuctionUrl(page, 'https://www.copart.com/dashboard'),
    ).resolves.toBe('https://www.copart.com/auctionWidget/999');
  });

  it('falls back to the target when the page lookup fails', async () => {
    const page = mockPage({ evaluate: jest.fn().mockRejectedValue(new Error('detached')) });

    await expect(
      resolvePreferredCopartAuctionUrl(page, 'https://www.copart.com/dashboard'),
    ).resolves.toBe('https://www.copart.com/dashboard');
  });
});

describe('findFirstVisibleSelector', () => {
  it('returns the first selector that becomes visible', async () => {
    const page = mockPage({
      waitForSelector: jest
        .fn()
        .mockRejectedValueOnce(new Error('missing'))
        .mockResolvedValueOnce(undefined),
    });

    await expect(findFirstVisibleSelector(page, ['#a', '#b', '#c'], 1234)).resolves.toBe('#b');
    expect(page.waitForSelector).toHaveBeenNthCalledWith(1, '#a', { visible: true, timeout: 1234 });
    expect(page.waitForSelector).toHaveBeenNthCalledWith(2, '#b', { visible: true, timeout: 1234 });
  });

  it('throws when no selector is visible', async () => {
    const page = mockPage({ waitForSelector: jest.fn().mockRejectedValue(new Error('missing')) });

    await expect(findFirstVisibleSelector(page, ['#a', '#b'])).rejects.toThrow(
      'None of the selectors matched: #a | #b',
    );
  });
});

describe('clickButtonByText and fillBidAmountField', () => {
  it('forwards patterns to the page and returns its result', async () => {
    const page = mockPage({ evaluate: jest.fn().mockResolvedValue(true) });

    await expect(clickButtonByText(page, ['Place bid'])).resolves.toBe(true);
    expect(page.evaluate).toHaveBeenCalledWith(expect.any(Function), ['Place bid']);
  });

  it('forwards the amount to the page and returns its result', async () => {
    const page = mockPage({ evaluate: jest.fn().mockResolvedValue(false) });

    await expect(fillBidAmountField(page, 2500)).resolves.toBe(false);
    expect(page.evaluate).toHaveBeenCalledWith(expect.any(Function), expect.any(Array), 2500);
  });
});

describe('readBidSubmissionOutcome', () => {
  const withBodyText = async (text: string) => {
    const page = mockPage({
      evaluate: jest.fn(
        (fn: (s: string[], e: string[]) => string, success: string[], error: string[]) =>
          Promise.resolve(fn(success, error)),
      ),
    });
    const globalWithDocument = global as unknown as {
      document?: { body: { innerText: string } };
    };
    globalWithDocument.document = { body: { innerText: text } };

    try {
      return await readBidSubmissionOutcome(page);
    } finally {
      delete globalWithDocument.document;
    }
  };

  it('reports errors before successes', async () => {
    await expect(withBodyText('Invalid bid: current bid is too low')).resolves.toBe('error');
  });

  it('reports success messages', async () => {
    await expect(withBodyText('Your bid has been placed')).resolves.toBe('success');
  });

  it('reports unknown when nothing matches', async () => {
    await expect(withBodyText('Please wait')).resolves.toBe('unknown');
  });
});

describe('safeCaptureScreenshot', () => {
  it('does nothing for a missing or closed page', async () => {
    await safeCaptureScreenshot(null, 'shot.png');
    const page = mockPage({ isClosed: () => true, screenshot: jest.fn() });

    await safeCaptureScreenshot(page, 'shot.png');
    expect(page.screenshot).not.toHaveBeenCalled();
  });

  it('captures a full-page screenshot and swallows failures', async () => {
    const page = mockPage({
      isClosed: () => false,
      screenshot: jest.fn().mockResolvedValue(undefined),
    });

    await safeCaptureScreenshot(page, 'shot.png');
    expect(page.screenshot).toHaveBeenCalledWith({ path: 'shot.png', fullPage: true });

    page.screenshot.mockRejectedValue(new Error('gone'));
    await expect(safeCaptureScreenshot(page, 'shot.png')).resolves.toBeUndefined();
  });
});

describe('waitForPostLoginState', () => {
  it('waits for navigation or the login selector with the normal timeout', async () => {
    const page = mockPage({
      waitForNavigation: jest.fn().mockResolvedValue(undefined),
      waitForSelector: jest.fn().mockResolvedValue(undefined),
    });

    await waitForPostLoginState(page);

    expect(page.waitForNavigation).toHaveBeenCalledWith({
      waitUntil: 'networkidle2',
      timeout: 30000,
    });
    expect(page.waitForSelector).toHaveBeenCalledWith(LOGIN_SUCCESS_SELECTOR, { timeout: 30000 });
  });

  it('uses a longer timeout for verification and swallows failures', async () => {
    const page = mockPage({
      waitForNavigation: jest.fn().mockRejectedValue(new Error('timeout')),
      waitForSelector: jest.fn().mockRejectedValue(new Error('timeout')),
    });

    await expect(waitForPostLoginState(page, true)).resolves.toBeUndefined();
    expect(page.waitForNavigation).toHaveBeenCalledWith({
      waitUntil: 'networkidle2',
      timeout: 120000,
    });
  });
});
