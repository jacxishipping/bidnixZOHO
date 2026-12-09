import type { Page } from 'puppeteer';

import { JSDOM } from 'jsdom';

import { randomDelay } from './copart-delay';
import { waitForCopartGalleryReadiness } from './copart-gallery-readiness';

jest.mock('./copart-delay', () => ({ randomDelay: jest.fn().mockResolvedValue(undefined) }));

const mockDelay = randomDelay as jest.MockedFunction<typeof randomDelay>;

type SetupWindow = (window: JSDOM['window']) => void;

type ReadinessOptions = {
  url?: string;
  requireStructuredImages?: boolean;
  setupWindow?: SetupWindow;
  rejectWait?: boolean;
  lotNumber?: string;
};

const runReadiness = async (html: string, bodyText: string, options: ReadinessOptions = {}) => {
  const dom = new JSDOM(html, { url: options.url ?? 'https://www.copart.com/dashboard' });
  const { window } = dom;

  Object.defineProperty(window.document.body, 'innerText', {
    configurable: true,
    value: bodyText,
  });
  options.setupWindow?.(window);

  const globals = globalThis as unknown as Record<string, unknown>;
  const previous = {
    document: globals.document,
    window: globals.window,
    location: globals.location,
  };

  globals.document = window.document;
  globals.window = window;
  globals.location = window.location;

  let predicateResult: unknown;
  const waitForFunction = options.rejectWait
    ? jest.fn().mockRejectedValue(new Error('waitForFunction timed out'))
    : jest.fn(
        async (
          fn: (lotNumber: string, requireStructuredImages: boolean) => unknown,
          _options: unknown,
          lotNumber: string,
          requireStructuredImages: boolean,
        ) => {
          predicateResult = await fn(lotNumber, requireStructuredImages);
        },
      );

  try {
    const page = { waitForFunction } as unknown as Page;
    await waitForCopartGalleryReadiness(page, options.lotNumber ?? '12345678', {
      requireStructuredImages: options.requireStructuredImages,
    });

    return { waitForFunction, predicateResult };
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

describe('waitForCopartGalleryReadiness', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('is ready when the lot URL and lot text are present', async () => {
    const { waitForFunction, predicateResult } = await runReadiness(
      '<body>Lot 12345678</body>',
      'Lot 12345678',
      { url: 'https://www.copart.com/lot/12345678' },
    );

    expect(predicateResult).toBe(true);
    expect(waitForFunction).toHaveBeenCalledWith(
      expect.any(Function),
      { timeout: 20000 },
      '12345678',
      false,
    );
    expect(mockDelay).toHaveBeenCalledWith(1200, 2200);
  });

  it('counts unique gallery images and ignores logos and thumbnails in structured mode', async () => {
    const { predicateResult } = await runReadiness(
      [
        '<img src="https://cs.copart.com/lotimages/1.jpg" />',
        '<img src="https://cs.copart.com/lotimages/1.jpg" />',
        '<img src="https://cs.copart.com/lotimages/2.png" />',
        '<img src="https://cs.copart.com/copart-logo.png" />',
        '<img src="https://cs.copart.com/lotimages/1_vthb.jpg" />',
      ].join(''),
      '',
      { requireStructuredImages: true },
    );

    expect(predicateResult).toBe(true);
  });

  it('is not ready in structured mode with only one gallery image', async () => {
    const { predicateResult } = await runReadiness(
      '<img src="https://cs.copart.com/lotimages/1.jpg" />',
      'Lot 12345678',
      { url: 'https://www.copart.com/lot/12345678', requireStructuredImages: true },
    );

    expect(predicateResult).toBe(false);
  });

  it('is ready when the Angular lot details match the current lot', async () => {
    const { predicateResult } = await runReadiness('<body></body>', '', {
      setupWindow: (window) => {
        (window as unknown as { angular: unknown }).angular = {
          element: () => ({
            injector: () => ({
              get: (name: string) =>
                name === 'lotDetails' ? { lotNumber: '12345678', imageList: [] } : null,
            }),
          }),
        };
      },
    });

    expect(predicateResult).toBe(true);
  });

  it('is ready in structured mode with more than one structured image', async () => {
    const { predicateResult } = await runReadiness('<body></body>', '', {
      requireStructuredImages: true,
      setupWindow: (window) => {
        (window as unknown as { angular: unknown }).angular = {
          element: () => ({
            injector: () => ({
              get: (name: string) =>
                name === 'lotDetails'
                  ? {
                      lotNumber: '12345678',
                      imageList: [
                        { fullUrl: 'https://cs.copart.com/lotimages/1.jpg' },
                        { highResUrl: 'https://cs.copart.com/lotimages/2.jpg' },
                        { image360Url: 'https://cs.copart.com/lotimages/3_360.jpg' },
                      ],
                    }
                  : null,
            }),
          }),
        };
      },
    });

    expect(predicateResult).toBe(true);
  });

  it('swallows waitForFunction timeouts and still delays', async () => {
    const { waitForFunction, predicateResult } = await runReadiness('', '', {
      rejectWait: true,
    });

    expect(predicateResult).toBeUndefined();
    expect(waitForFunction).toHaveBeenCalledTimes(1);
    expect(mockDelay).toHaveBeenCalledWith(1200, 2200);
  });
});
