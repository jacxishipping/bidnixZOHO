import type { CopartPageRow, CopartPageSnapshot } from '../auction-accounts.service';
import { extractPageSnapshots } from './copart-page-snapshots';
import type { PageSnapshotsContext } from './copart-page-snapshots';
import type { CopartPageTarget } from './copart-page-extraction';

jest.mock('./copart-delay', () => ({ randomDelay: jest.fn().mockResolvedValue(undefined) }));

const target = (key: string, url: string): CopartPageTarget => ({ key, label: key, url });

const row = (values: Record<string, string>): CopartPageRow => ({ values, primaryUrl: null });

const snapshot = (
  key: string,
  rows: CopartPageRow[] = [],
  url = `https://www.copart.com/${key}`,
): CopartPageSnapshot => ({
  key,
  label: key,
  url,
  headers: [],
  rows,
  rowCount: rows.length,
  emptyMessage: null,
});

const createContext = (): PageSnapshotsContext => ({
  logger: { debug: jest.fn(), warn: jest.fn(), log: jest.fn() },
  safeGoto: jest.fn().mockResolvedValue(undefined),
  extractPaginatedPageSnapshot: jest.fn(),
});

const createPage = () => ({ waitForFunction: jest.fn().mockResolvedValue(undefined) });

describe('extractPageSnapshots', () => {
  it('navigates, extracts and logs each target, waiting for G2 auction content', async () => {
    const context = createContext();
    const page = createPage();
    const saleList = target('sale-list', 'https://www.copart.com/sale-list');
    const todaysAuctions = target('todays-auctions', 'https://g2auction.copart.com/g2/#/auction');

    (context.extractPaginatedPageSnapshot as jest.Mock).mockImplementation(
      (_page: unknown, pageTarget: CopartPageTarget) =>
        Promise.resolve(
          pageTarget.key === 'todays-auctions'
            ? snapshot(pageTarget.key, [row({ 'Yard number': '12', Lane: 'A' })])
            : snapshot(pageTarget.key, [row({ Lot: '1' })]),
        ),
    );

    const result = await extractPageSnapshots(context, page, [saleList, todaysAuctions]);

    expect(result.map((entry) => entry.key)).toEqual(['sale-list', 'todays-auctions']);
    expect(context.safeGoto).toHaveBeenNthCalledWith(1, page, saleList.url, {
      waitUntil: 'networkidle2',
      timeout: 60000,
    });
    expect(context.safeGoto).toHaveBeenNthCalledWith(2, page, todaysAuctions.url, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    expect(page.waitForFunction).toHaveBeenCalledWith(
      expect.any(Function),
      { timeout: 15000 },
      true,
    );
    expect(context.logger.log).toHaveBeenCalledWith(
      `G2 todays-auctions scrape from ${todaysAuctions.url}: rows=1, rowsWithYardAndLane=1, emptyMessage=none, laneSamples=12-A`,
    );
    expect(context.logger.log).toHaveBeenCalledWith(
      `Page snapshot "sale-list" from ${saleList.url}: 1 rows, 0 headers, emptyMessage=none`,
    );
  });

  it('skips a duplicate key once rows have been collected', async () => {
    const context = createContext();
    const first = target('sale-list', 'https://www.copart.com/sale-list');
    const second = target('sale-list', 'https://www.copart.com/sale-list?page=2');

    (context.extractPaginatedPageSnapshot as jest.Mock).mockResolvedValue(
      snapshot('sale-list', [row({ Lot: '1' })]),
    );

    await extractPageSnapshots(context, createPage(), [first, second]);

    expect(context.safeGoto).toHaveBeenCalledTimes(1);
    expect(context.logger.debug).toHaveBeenCalledWith(
      expect.stringContaining('already have 1 rows for key "sale-list"'),
    );
  });

  it('warns and still extracts when the auction content wait times out', async () => {
    const context = createContext();
    const page = createPage();
    page.waitForFunction.mockRejectedValue(new Error('timeout'));
    const todaysAuctions = target('todays-auctions', 'https://www.copart.com/todays-auctions');

    (context.extractPaginatedPageSnapshot as jest.Mock).mockResolvedValue(
      snapshot('todays-auctions'),
    );

    await extractPageSnapshots(context, page, [todaysAuctions]);

    expect(context.logger.warn).toHaveBeenCalledWith(
      `Today's auctions page at ${todaysAuctions.url} did not render expected content within timeout`,
    );
    expect(context.extractPaginatedPageSnapshot).toHaveBeenCalledWith(page, todaysAuctions);
  });

  it('replaces an empty duplicate snapshot with the first non-empty one', async () => {
    const context = createContext();
    const first = target('todays-auctions', 'https://www.copart.com/todays-auctions');
    const second = target('todays-auctions', 'https://g2auction.copart.com/g2/#/auction');
    const third = target('todays-auctions', 'https://www.copart.com/todays-auctions-2');

    (context.extractPaginatedPageSnapshot as jest.Mock)
      .mockResolvedValueOnce(snapshot('todays-auctions', [], first.url))
      .mockResolvedValueOnce(
        snapshot('todays-auctions', [row({ Lot: '1' }), row({ Lot: '2' })], second.url),
      );

    const [merged] = await extractPageSnapshots(context, createPage(), [first, second, third]);

    expect(context.safeGoto).toHaveBeenCalledTimes(2);
    expect(merged.url).toBe(second.url);
    expect(merged.rows.map((entry) => entry.values.Lot)).toEqual(['1', '2']);
    expect(merged.rowCount).toBe(2);
  });
});
