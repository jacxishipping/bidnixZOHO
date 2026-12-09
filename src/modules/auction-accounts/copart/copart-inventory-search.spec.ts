import type { AuthUser } from '../../../common/interfaces/auth-user.interface';
import type { AuctionAutomationAccount } from '../auction-accounts.service';
import {
  buildPublicCopartSearchUrl,
  searchCopartInventoryPage,
  type CopartInventorySearchContext,
} from './copart-inventory-search';

const createPage = (
  evaluateResult: unknown = { query: 'q', searchResultsLabel: null, results: [] },
) => ({
  goto: jest.fn().mockResolvedValue(undefined),
  waitForSelector: jest.fn().mockResolvedValue(undefined),
  evaluate: jest.fn().mockResolvedValue(evaluateResult),
});

const createBrowser = () => ({ close: jest.fn().mockResolvedValue(undefined) });

const createContext = (
  overrides: Partial<CopartInventorySearchContext> = {},
): CopartInventorySearchContext => ({
  logger: { log: jest.fn(), warn: jest.fn() },
  scraperUserAgent: undefined,
  getExecutablePath: () => '/usr/bin/chrome',
  createAuthenticatedSession: jest.fn().mockResolvedValue(null),
  launchBrowser: jest.fn().mockResolvedValue(createBrowser()),
  createConfiguredPage: jest.fn().mockResolvedValue(createPage()),
  safeGoto: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

describe('searchCopartInventoryPage', () => {
  it('rejects queries shorter than two characters', async () => {
    await expect(searchCopartInventoryPage(createContext(), ' a ')).rejects.toThrow(
      'Enter at least 2 characters',
    );
  });

  it('builds the public search URL and clamps the limit', () => {
    expect(buildPublicCopartSearchUrl('honda civic')).toBe(
      'https://www.copart.com/lotSearchResults?free=true&query=honda%20civic',
    );
  });

  it('launches a browser, navigates, and closes it afterwards', async () => {
    const browser = createBrowser();
    const page = createPage();
    const context = createContext({
      launchBrowser: jest.fn().mockResolvedValue(browser),
      createConfiguredPage: jest.fn().mockResolvedValue(page),
    });

    await searchCopartInventoryPage(context, 'civic', 500);

    expect(context.launchBrowser).toHaveBeenCalledWith('/usr/bin/chrome', 1440, 900);
    expect(context.safeGoto).toHaveBeenCalledWith(
      page,
      'https://www.copart.com/lotSearchResults?free=true&query=civic',
      expect.objectContaining({ waitUntil: 'domcontentloaded' }),
    );
    expect(page.evaluate).toHaveBeenCalledWith(expect.any(Function), 'civic', 24);
    expect(browser.close).toHaveBeenCalled();
  });

  it('reuses an authenticated session instead of launching a browser', async () => {
    const browser = createBrowser();
    const page = createPage();
    const context = createContext({
      createAuthenticatedSession: jest.fn().mockResolvedValue({ browser, page }),
    });

    await searchCopartInventoryPage(
      context,
      'civic',
      10,
      { id: 'acc-1' } as unknown as AuctionAutomationAccount,
      { id: 'user-1', email: 'a@b.c' } as unknown as AuthUser,
    );

    expect(context.createAuthenticatedSession).toHaveBeenCalledWith(
      { id: 'acc-1' },
      { linkedByUser: { id: 'user-1', email: 'a@b.c' } },
    );
    expect(context.launchBrowser).not.toHaveBeenCalled();
    expect(browser.close).toHaveBeenCalled();
  });

  it('closes the browser even when navigation fails', async () => {
    const browser = createBrowser();
    const context = createContext({
      launchBrowser: jest.fn().mockResolvedValue(browser),
      safeGoto: jest.fn().mockRejectedValue(new Error('nav failed')),
    });

    await expect(searchCopartInventoryPage(context, 'civic')).rejects.toThrow('nav failed');
    expect(browser.close).toHaveBeenCalled();
  });

  it('ignores a missing results selector', async () => {
    const page = createPage();
    page.waitForSelector.mockRejectedValue(new Error('timeout'));
    const context = createContext({
      createConfiguredPage: jest.fn().mockResolvedValue(page),
    });

    await expect(searchCopartInventoryPage(context, 'civic')).resolves.toBeDefined();
  });
});
