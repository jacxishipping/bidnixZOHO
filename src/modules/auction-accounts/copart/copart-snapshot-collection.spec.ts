import { collectAndPersistAccountSnapshot } from './copart-snapshot-collection';

jest.mock('./copart-delay', () => ({ randomDelay: jest.fn().mockResolvedValue(undefined) }));
jest.mock('./copart-dashboard-extraction', () => ({ extractDashboardData: jest.fn() }));
jest.mock('./copart-page-snapshots', () => ({ extractPageSnapshots: jest.fn() }));
jest.mock('./copart-snapshot-enrichment', () => ({ enrichPageSnapshotsWithLotDetails: jest.fn() }));
jest.mock('./copart-snapshot-sync', () => ({ syncCopartSnapshots: jest.fn() }));
jest.mock('./copart-auction-calendar', () => ({ scrapeCopartAuctionCalendar: jest.fn() }));
jest.mock('./copart-cookies', () => ({
  normalizeCopartCookies: jest.fn((cookies) => cookies),
  formatCookieForExtensionSchema: jest.fn((cookie) => ({ name: cookie.name, value: cookie.value })),
}));

const { extractDashboardData } = jest.requireMock('./copart-dashboard-extraction') as {
  extractDashboardData: jest.Mock;
};
const { extractPageSnapshots } = jest.requireMock('./copart-page-snapshots') as {
  extractPageSnapshots: jest.Mock;
};
const { enrichPageSnapshotsWithLotDetails } = jest.requireMock('./copart-snapshot-enrichment') as {
  enrichPageSnapshotsWithLotDetails: jest.Mock;
};
const { syncCopartSnapshots } = jest.requireMock('./copart-snapshot-sync') as {
  syncCopartSnapshots: jest.Mock;
};
const { scrapeCopartAuctionCalendar } = jest.requireMock('./copart-auction-calendar') as {
  scrapeCopartAuctionCalendar: jest.Mock;
};

const account = { id: 'account-1', dealerId: 'dealer-1', email: 'dealer@example.com' } as never;

function createPage() {
  return {
    url: jest.fn().mockReturnValue('https://www.copart.com/auctionDashboard'),
    cookies: jest.fn((url: string) =>
      Promise.resolve(
        url.includes('g2auction') ? [{ name: 'g2', value: '2' }] : [{ name: 'dash', value: '1' }],
      ),
    ),
  };
}

function createContext(overrides: Record<string, unknown> = {}) {
  return {
    logger: { log: jest.fn(), warn: jest.fn() },
    config: {
      copartDashboardUrl: 'https://www.copart.com/auctionDashboard',
      scraperExtractionSelectors: [],
    },
    auctionAccountsService: {
      saveSessionState: jest.fn().mockResolvedValue(undefined),
      updateRunMetadata: jest.fn().mockResolvedValue(undefined),
    },
    sessionTtlMs: 86400000,
    pageTargets: [{ key: 'my-bids', label: 'My Bids', url: 'https://www.copart.com/myBids' }],
    normalizePageSnapshots: jest.fn((snapshots) => snapshots),
    logCopartSnapshotMetrics: jest.fn(),
    safeGoto: jest.fn().mockResolvedValue(undefined),
    pageSnapshotsContext: jest.fn().mockReturnValue({}),
    snapshotSyncContext: jest.fn().mockReturnValue({}),
    enrichSnapshotsContext: jest.fn().mockReturnValue({}),
    auctionCalendarContext: jest.fn().mockReturnValue({}),
    ...overrides,
  };
}

const baseOptions = {
  startedAt: new Date('2026-01-01T00:00:00.000Z'),
  usedCachedSession: false,
  cookieExpiresAt: '2026-01-02T00:00:00.000Z',
  syncVehiclesAndBids: true,
};

describe('collectAndPersistAccountSnapshot', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    extractDashboardData.mockResolvedValue({
      summary: 'Dashboard summary',
      accountName: 'Dealer',
      greeting: 'Hello',
      selectorHits: {},
      modules: [],
      dashboardCounters: [],
      visibleSections: [],
    });
    extractPageSnapshots.mockResolvedValue([{ key: 'my-bids', rows: [], rowCount: 0 }]);
    enrichPageSnapshotsWithLotDetails.mockResolvedValue([]);
    syncCopartSnapshots.mockResolvedValue({ vehiclesCreated: 1 });
    scrapeCopartAuctionCalendar.mockResolvedValue({
      totalEntries: 2,
      days: [{ date: '2026-01-02' }],
    });
  });

  it('skips historical collection and sync when both are disabled', async () => {
    const context = createContext();
    const page = createPage();

    const result = await collectAndPersistAccountSnapshot(context, account, page as never, {
      ...baseOptions,
      includeHistoricalData: false,
      syncVehiclesAndBids: false,
    });

    expect(extractPageSnapshots).not.toHaveBeenCalled();
    expect(syncCopartSnapshots).not.toHaveBeenCalled();
    expect(enrichPageSnapshotsWithLotDetails).not.toHaveBeenCalled();
    expect(scrapeCopartAuctionCalendar).not.toHaveBeenCalled();
    expect(context.logCopartSnapshotMetrics).not.toHaveBeenCalled();
    expect(result.details.extractedData).toBe('Dashboard summary');
    expect(result.details.authenticated).toBe(true);
    expect(context.auctionAccountsService.updateRunMetadata).toHaveBeenCalledWith(
      'account-1',
      expect.objectContaining({ lastRunStatus: 'success', lastRunAt: baseOptions.startedAt }),
    );
  });

  it('collects, enriches, syncs and scrapes the calendar for historical runs', async () => {
    const context = createContext();
    const page = createPage();

    const result = await collectAndPersistAccountSnapshot(context, account, page as never, {
      ...baseOptions,
      includeHistoricalData: true,
    });

    expect(extractPageSnapshots).toHaveBeenCalledWith({}, page, context.pageTargets);
    expect(context.logCopartSnapshotMetrics).toHaveBeenCalledWith('account-1', [
      { key: 'my-bids', rows: [], rowCount: 0 },
    ]);
    expect(syncCopartSnapshots).toHaveBeenCalledWith({}, 'dealer-1', 'account-1', [
      { key: 'my-bids', rows: [], rowCount: 0 },
    ]);
    expect(enrichPageSnapshotsWithLotDetails).toHaveBeenCalled();
    expect(scrapeCopartAuctionCalendar).toHaveBeenCalledWith(page, {});
    expect(result.details.syncSummary).toEqual({ vehiclesCreated: 1 });
    expect(result.auctionCalendar).toEqual({ totalEntries: 2, days: [{ date: '2026-01-02' }] });
  });

  it('persists merged cookies and linked-by metadata', async () => {
    const context = createContext();
    const page = createPage();

    await collectAndPersistAccountSnapshot(context, account, page as never, {
      ...baseOptions,
      includeHistoricalData: false,
      linkedByUserId: 'user-1',
      linkedByUserEmail: 'user@example.com',
    });

    expect(context.safeGoto).toHaveBeenCalledWith(
      page,
      'https://www.copart.com/auctionDashboard?auctionDetails=23-CC',
      { waitUntil: 'networkidle2', timeout: 60000 },
    );
    expect(context.auctionAccountsService.saveSessionState).toHaveBeenCalledWith(
      'account-1',
      expect.objectContaining({
        expiresAt: '2026-01-02T00:00:00.000Z',
        copartEmail: 'dealer@example.com',
        linkedByUserId: 'user-1',
        linkedByUserEmail: 'user@example.com',
        cookies: [
          { name: 'dash', value: '1' },
          { name: 'g2', value: '2' },
        ],
      }),
    );
  });

  it('defaults the cookie expiry when none is supplied', async () => {
    const context = createContext();
    const page = createPage();

    await collectAndPersistAccountSnapshot(context, account, page as never, {
      ...baseOptions,
      cookieExpiresAt: null,
      includeHistoricalData: false,
    });

    const state = context.auctionAccountsService.saveSessionState.mock.calls[0][1];
    expect(new Date(state.expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(context.auctionAccountsService.updateRunMetadata).toHaveBeenCalledWith(
      'account-1',
      expect.objectContaining({ lastSessionExpiresAt: null }),
    );
  });

  it('warns but continues when calendar scraping fails', async () => {
    scrapeCopartAuctionCalendar.mockRejectedValue(new Error('calendar down'));
    const context = createContext();

    const result = await collectAndPersistAccountSnapshot(context, account, createPage() as never, {
      ...baseOptions,
      includeHistoricalData: true,
    });

    expect(context.logger.warn).toHaveBeenCalledWith(
      'Auction calendar sync failed for account account-1: calendar down',
    );
    expect(result.auctionCalendar).toBeNull();
    expect(context.auctionAccountsService.updateRunMetadata).toHaveBeenCalledWith(
      'account-1',
      expect.objectContaining({ lastRunStatus: 'success' }),
    );
  });

  it('warns but continues when cookie capture fails', async () => {
    const page = createPage();
    page.cookies.mockRejectedValue(new Error('cookie jar closed'));
    const context = createContext();

    await collectAndPersistAccountSnapshot(context, account, page as never, {
      ...baseOptions,
      includeHistoricalData: false,
    });

    expect(context.logger.warn).toHaveBeenCalledWith(
      'g2auction cookie capture failed for account account-1: cookie jar closed',
    );
    expect(context.auctionAccountsService.saveSessionState).not.toHaveBeenCalled();
    expect(context.auctionAccountsService.updateRunMetadata).toHaveBeenCalled();
  });
});
