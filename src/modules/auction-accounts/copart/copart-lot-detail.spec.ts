import type { Page } from 'puppeteer';

import { JSDOM } from 'jsdom';

import { extractCopartLotDetail, type CopartLotDetail } from './copart-lot-detail';

type SetupWindow = (window: JSDOM['window']) => void;

const runExtraction = async (
  html: string,
  bodyText: string,
  setupWindow?: SetupWindow,
): Promise<CopartLotDetail> => {
  const dom = new JSDOM(html, { url: 'https://www.copart.com/lot/555' });
  const { window } = dom;

  Object.defineProperty(window.document.body, 'innerText', {
    configurable: true,
    value: bodyText,
  });
  setupWindow?.(window);

  const globals = globalThis as unknown as Record<string, unknown>;
  const previous = {
    document: globals.document,
    window: globals.window,
    location: globals.location,
  };

  globals.document = window.document;
  globals.window = window;
  globals.location = window.location;

  try {
    const page = {
      evaluate: jest.fn(async (fn: () => Promise<CopartLotDetail>) => fn()),
    } as unknown as Page;

    return await extractCopartLotDetail(page, '555');
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete globals[key];
      } else {
        globals[key] = value;
      }
    }
    window.close();
  }
};

describe('extractCopartLotDetail', () => {
  it('extracts vehicle metadata, money and dates from the page text', async () => {
    const detail = await runExtraction(
      '<h1>2019 HONDA ACCORD EX</h1>',
      [
        '2019 HONDA ACCORD EX',
        'Seller',
        'ACME AUTO SALES',
        'VIN: 1HGCV1F3XKA123456',
        'Lot number: LOT-555',
        'Location: Dallas TX',
        'Primary damage: Front end',
        'Title code',
        'SALVAGE',
        'Odometer',
        '45,123 mi',
        'Est. Retail value',
        '$12,345',
        'Sale date',
        'Jan 15, 2024',
      ].join('\n'),
    );

    expect(detail).toMatchObject({
      lotNumber: '555',
      sourceUrl: 'https://www.copart.com/lot/555',
      year: 2019,
      make: 'HONDA',
      model: 'ACCORD EX',
      vin: '1HGCV1F3XKA123456',
      location: 'Dallas TX',
      titleCode: 'SALVAGE',
      damage: 'Front end',
      odometer: '45,123 mi',
      estimatedValue: 12345,
      auctionDate: new Date('Jan 15, 2024').toISOString(),
      description: 'Location: Dallas TX | Title: SALVAGE | Damage: Front end',
      sellerName: 'ACME AUTO SALES',
      saleTitle: '2019 HONDA ACCORD EX',
    });
    expect(detail.specifications).toMatchObject({
      'Title Code': 'SALVAGE',
      Odometer: '45,123 mi',
      'Primary Damage': 'Front end',
      'Estimated Retail Value': '$12,345',
      'Sale Date': 'Jan 15, 2024',
    });
  });

  it('falls back to the og title and ignores invalid dates', async () => {
    const detail = await runExtraction(
      '<meta property="og:title" content="2020 TOYOTA CAMRY SE" /><title>Online Car Auctions | Copart</title>',
      ['Lot number: 555', 'Sale date', 'not-a-date', 'Est. Retail value', 'Call for price'].join(
        '\n',
      ),
    );

    expect(detail.saleTitle).toBe('2020 TOYOTA CAMRY SE');
    expect(detail).toMatchObject({ year: 2020, make: 'TOYOTA', model: 'CAMRY SE' });
    expect(detail.auctionDate).toBeNull();
    expect(detail.estimatedValue).toBeNull();
  });

  it('keeps only likely Copart photo URLs and deduplicates them', async () => {
    const detail = await runExtraction(
      [
        '<img src="https://cs.copart.com/v1/AUTH_x/lotimages/111_1.jpg" />',
        '<img src="https://cs.copart.com/v1/AUTH_x/lotimages/111_1.jpg" />',
        '<img src="https://cs.copart.com/logo.svg" />',
        '<img src="https://cs.copart.com/images/lot-details/thumb.jpg" />',
        '<img src="https://cs.copart.com/copart-logo.png" />',
        '<img data-src="https://cs.copart.com/v1/AUTH_x/lpp/222_1.JPG" />',
        '<img srcset="https://cs.copart.com/v1/AUTH_x/lotimages/333_1.jpg 1x, https://cs.copart.com/v1/AUTH_x/lotimages/333_2.webp 2x" />',
        '<meta property="og:image" content="/v1/AUTH_x/lotimages/444_1.png" />',
      ].join(''),
      'Lot number: 555',
    );

    expect(detail.imageUrls).toEqual([
      'https://cs.copart.com/v1/AUTH_x/lotimages/111_1.jpg',
      'https://cs.copart.com/v1/AUTH_x/lpp/222_1.JPG',
      'https://cs.copart.com/v1/AUTH_x/lotimages/333_1.jpg',
      'https://cs.copart.com/v1/AUTH_x/lotimages/333_2.webp',
      'https://www.copart.com/v1/AUTH_x/lotimages/444_1.png',
    ]);
    expect(detail.imageUrl).toBe('https://cs.copart.com/v1/AUTH_x/lotimages/111_1.jpg');
  });

  it('prefers structured Angular lot images over DOM scraping', async () => {
    const detail = await runExtraction(
      '<img src="https://cs.copart.com/v1/AUTH_x/lotimages/999_1.jpg" />',
      'Lot number: 555',
      (window) => {
        (window as unknown as { angular: unknown }).angular = {
          element: () => ({
            injector: () => ({
              get: (name: string) =>
                name === 'startupRestService'
                  ? {
                      getLotImages: (_lot: string, callback: (payload: unknown) => void) =>
                        callback({
                          data: {
                            imagesList: {
                              content: [
                                {
                                  imageTypeCode: 'IMG',
                                  fullUrl: '/v1/lotimages/1.jpg',
                                  highResUrl: '/v1/lotimages/1_hrs.jpg',
                                },
                                { imageTypeCode: 'ENGINE', highResUrl: '/v1/lotimages/2_hrs.jpg' },
                                { imageTypeCode: '360', image360Url: '/v1/lotimages/3_360.jpg' },
                              ],
                            },
                          },
                        }),
                    }
                  : null,
            }),
          }),
        };
      },
    );

    expect(detail.imageUrls).toEqual([
      'https://www.copart.com/v1/lotimages/1.jpg',
      'https://www.copart.com/v1/lotimages/2_hrs.jpg',
      'https://www.copart.com/v1/lotimages/3_360.jpg',
    ]);
    expect(detail.imageUrl).toBe('https://www.copart.com/v1/lotimages/1.jpg');
  });

  it('collects meaningful seller highlights only', async () => {
    const detail = await runExtraction(
      [
        '<span class="highlight-badge">Run and Drive</span>',
        '<span class="badge">Watchlist</span>',
        '<span class="chip">{{ app.label }}</span>',
        `<span class="flag">${'Very long highlight text '.repeat(5)}</span>`,
      ].join(''),
      ['Lot number: 555', 'Clean Title'].join('\n'),
    );

    expect(detail.sellerHighlights).toEqual(['Run and Drive', 'Clean Title']);
  });
});
