import type { Browser } from 'puppeteer';

import type { CopartPageRow, CopartPageSnapshot } from '../auction-accounts.service';
import { buildCopartSaleTitle } from './copart-parsing';
import { extractCopartLotDetail } from './copart-lot-detail';
import type { CopartLotDetail } from './copart-lot-detail';
import { enrichPageSnapshotsWithLotDetails } from './copart-snapshot-enrichment';
import type { EnrichSnapshotsContext } from './copart-snapshot-enrichment';

jest.mock('./copart-lot-detail', () => ({ extractCopartLotDetail: jest.fn() }));
jest.mock('./copart-delay', () => ({ randomDelay: jest.fn().mockResolvedValue(undefined) }));

const mockExtract = extractCopartLotDetail as jest.MockedFunction<typeof extractCopartLotDetail>;

const buildDetail = (overrides: Partial<CopartLotDetail> = {}): CopartLotDetail => ({
  lotNumber: '12345678',
  sourceUrl: 'https://www.copart.com/lot/12345678',
  year: 2019,
  make: 'HONDA',
  model: 'ACCORD EX',
  vin: '1HGCV1F3XKA123456',
  location: 'Dallas TX',
  titleCode: 'SALVAGE',
  damage: 'Front end',
  odometer: '45,123 mi',
  estimatedValue: 12345,
  auctionDate: '2024-01-15T00:00:00.000Z',
  description: 'Location: Dallas TX | Title: SALVAGE | Damage: Front end',
  imageUrl: 'https://cs.copart.com/lotimages/1.jpg',
  imageUrls: ['https://cs.copart.com/lotimages/1.jpg'],
  sellerName: 'ACME AUTO',
  saleTitle: '2019 HONDA ACCORD EX',
  sellerHighlights: ['Run and Drive'],
  specifications: {},
  ...overrides,
});

const buildRow = (overrides: Partial<CopartPageRow> = {}): CopartPageRow => ({
  values: {},
  primaryUrl: 'https://www.copart.com/row',
  imageUrl: null,
  normalized: { lotNumber: '12345678', year: 2010, make: 'OLD', model: 'CAR' },
  ...overrides,
});

const buildSnapshot = (key: string, rows: CopartPageRow[]): CopartPageSnapshot => ({
  key,
  label: key,
  url: 'https://www.copart.com/dashboard',
  headers: [],
  rows,
  rowCount: rows.length,
  emptyMessage: null,
});

type Harness = {
  context: EnrichSnapshotsContext;
  page: unknown;
  replacementPage: unknown;
  browser: Browser;
};

const createHarness = (): Harness => {
  const browser = {} as Browser;
  const page = {
    viewport: jest.fn(() => ({ width: 1280, height: 720 })),
    browser: jest.fn(() => browser),
  };
  const replacementPage = {
    viewport: jest.fn(() => ({ width: 1280, height: 720 })),
  };

  return {
    context: {
      logger: { warn: jest.fn() },
      safeGoto: jest.fn().mockResolvedValue(undefined),
      isRecoverablePageNavigationError: jest.fn().mockReturnValue(false),
      createConfiguredPage: jest.fn().mockResolvedValue(replacementPage),
    },
    page,
    replacementPage,
    browser,
  };
};

describe('enrichPageSnapshotsWithLotDetails', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('merges lot detail into sale-list rows', async () => {
    const harness = createHarness();
    mockExtract.mockResolvedValue(buildDetail());

    const [snapshot] = await enrichPageSnapshotsWithLotDetails(harness.context, harness.page, [
      buildSnapshot('sale-list', [buildRow()]),
    ]);

    const row = snapshot.rows[0];
    expect(row.imageUrl).toBe('https://cs.copart.com/lotimages/1.jpg');
    expect(row.primaryUrl).toBe('https://www.copart.com/lot/12345678');
    expect(row.normalized).toMatchObject({
      lotNumber: '12345678',
      year: 2019,
      make: 'HONDA',
      model: 'ACCORD EX',
      vin: '1HGCV1F3XKA123456',
      location: 'Dallas TX',
      titleCode: 'SALVAGE',
      damage: 'Front end',
      odometer: '45,123 mi',
      estimatedValue: 12345,
      auctionDate: '2024-01-15T00:00:00.000Z',
      description: 'Location: Dallas TX | Title: SALVAGE | Damage: Front end',
      sourceUrl: 'https://www.copart.com/lot/12345678',
      imageUrl: 'https://cs.copart.com/lotimages/1.jpg',
      imageUrls: ['https://cs.copart.com/lotimages/1.jpg'],
      sellerName: 'ACME AUTO',
      saleTitle: '2019 HONDA ACCORD EX',
      sellerHighlights: ['Run and Drive'],
    });
    expect(harness.context.safeGoto).toHaveBeenCalledWith(
      harness.page,
      'https://www.copart.com/lot/12345678',
      { waitUntil: 'domcontentloaded', timeout: 60000 },
    );
  });

  it('keeps row vehicle fields on non sale-list snapshots and falls back to a built sale title', async () => {
    const harness = createHarness();
    mockExtract.mockResolvedValue(buildDetail({ saleTitle: null }));

    const [snapshot] = await enrichPageSnapshotsWithLotDetails(harness.context, harness.page, [
      buildSnapshot('watchlist', [buildRow()]),
    ]);

    const normalized = snapshot.rows[0].normalized;
    expect(normalized).toMatchObject({ year: 2010, make: 'OLD', model: 'CAR' });
    expect(normalized?.vin).toBeNull();
    expect(normalized?.saleTitle).toBe(
      buildCopartSaleTitle({
        year: 2010,
        make: 'OLD',
        model: 'CAR',
        auctionDate: null,
        location: null,
      }),
    );
  });

  it('deduplicates lot targets and skips rows without a lot number', async () => {
    const harness = createHarness();
    mockExtract.mockResolvedValue(buildDetail());

    await enrichPageSnapshotsWithLotDetails(harness.context, harness.page, [
      buildSnapshot('sale-list', [buildRow(), buildRow({ normalized: { lotNumber: null } })]),
      buildSnapshot('watchlist', [buildRow()]),
    ]);

    expect(mockExtract).toHaveBeenCalledTimes(1);
    expect(harness.context.safeGoto).toHaveBeenCalledTimes(1);
  });

  it('skips rows that already have an image when onlyWhenMissingImage is set', async () => {
    const harness = createHarness();
    mockExtract.mockResolvedValue(buildDetail());

    await enrichPageSnapshotsWithLotDetails(
      harness.context,
      harness.page,
      [
        buildSnapshot('sale-list', [
          buildRow({ imageUrl: 'https://existing/1.jpg' }),
          buildRow({ normalized: { lotNumber: '87654321' } }),
        ]),
      ],
      { onlyWhenMissingImage: true },
    );

    expect(mockExtract).toHaveBeenCalledTimes(1);
    expect(harness.context.safeGoto).toHaveBeenCalledWith(
      harness.page,
      'https://www.copart.com/lot/87654321',
      expect.anything(),
    );
  });

  it('recovers from a recoverable navigation error by creating a configured page', async () => {
    const harness = createHarness();
    harness.context.isRecoverablePageNavigationError = jest.fn().mockReturnValue(true);
    mockExtract
      .mockRejectedValueOnce(new Error('net::ERR_ABORTED'))
      .mockResolvedValueOnce(buildDetail());

    const [snapshot] = await enrichPageSnapshotsWithLotDetails(harness.context, harness.page, [
      buildSnapshot('sale-list', [buildRow()]),
    ]);

    expect(harness.context.safeGoto).toHaveBeenCalledTimes(2);
    expect(harness.context.createConfiguredPage).toHaveBeenCalledWith(harness.browser, {
      viewportWidth: 1280,
      viewportHeight: 720,
    });
    expect(harness.context.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Recovering Copart lot-detail page'),
    );
    expect(snapshot.rows[0].imageUrl).toBe('https://cs.copart.com/lotimages/1.jpg');
  });

  it('leaves rows untouched after a non-recoverable failure', async () => {
    const harness = createHarness();
    mockExtract.mockRejectedValue(new Error('boom'));
    const row = buildRow();

    const [snapshot] = await enrichPageSnapshotsWithLotDetails(harness.context, harness.page, [
      buildSnapshot('sale-list', [row]),
    ]);

    expect(harness.context.safeGoto).toHaveBeenCalledTimes(1);
    expect(harness.context.createConfiguredPage).not.toHaveBeenCalled();
    expect(snapshot.rows[0]).toEqual(row);
  });
});
