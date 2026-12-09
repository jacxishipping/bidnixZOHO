import type { Page } from 'puppeteer';
import { scrapeCopartAuctionCalendar } from './copart-auction-calendar';

type RawEntry = {
  yardNumber: string | null;
  laneName: string | null;
  saleName: string | null;
  saleTime: string | null;
  itemCount: string | null;
  location: string | null;
  viewListUrl: string | null;
  primaryUrl: string | null;
  dayKey: string | null;
};

const createEntry = (overrides: Partial<RawEntry> = {}): RawEntry => ({
  yardNumber: '1',
  laneName: 'A',
  saleName: 'Yard 1',
  saleTime: null,
  itemCount: '10',
  location: 'Yard 1',
  viewListUrl: 'https://www.copart.com/saleListResult/1',
  primaryUrl: 'https://www.copart.com/saleListResult/1',
  dayKey: null,
  ...overrides,
});

const createPage = (raw: RawEntry[]) => ({
  goto: jest.fn().mockResolvedValue(undefined),
  waitForFunction: jest.fn().mockResolvedValue(undefined),
  evaluate: jest.fn().mockResolvedValue(raw),
});

const createContext = () => ({
  logger: { log: jest.fn(), warn: jest.fn() },
  safeGoto: jest.fn().mockResolvedValue(undefined),
});

describe('scrapeCopartAuctionCalendar', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setTimeout'] });
    jest.setSystemTime(new Date('2026-03-10T12:00:00'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('navigates to the calendar, groups entries by day, and sorts unscheduled last', async () => {
    const page = createPage([
      createEntry({ dayKey: '2026-03-12', yardNumber: '3' }),
      createEntry({ dayKey: null, yardNumber: '9' }),
      createEntry({ dayKey: '2026-03-10', yardNumber: '1' }),
    ]);
    const context = createContext();

    const result = await scrapeCopartAuctionCalendar(page as unknown as Page, context);

    expect(context.safeGoto).toHaveBeenCalledWith(
      page,
      'https://www.copart.com/auctionCalendar',
      expect.objectContaining({ waitUntil: 'networkidle2' }),
    );
    expect(result.sourceUrl).toBe('https://www.copart.com/auctionCalendar');
    expect(result.days.map((day) => day.date ?? 'Unscheduled')).toEqual([
      '2026-03-10',
      '2026-03-12',
      'Unscheduled',
    ]);
    expect(result.totalEntries).toBe(3);
    expect(context.logger.log).toHaveBeenCalledWith(expect.stringContaining('3 entries'));
  });

  it('classifies today entries by sale time and future days as upcoming', async () => {
    const page = createPage([
      createEntry({ dayKey: '2026-03-10', saleTime: '9:00 AM' }),
      createEntry({ dayKey: '2026-03-10', saleTime: '5:00 PM', laneName: 'B' }),
      createEntry({ dayKey: '2026-03-11' }),
      createEntry({ dayKey: 'not-a-date' }),
    ]);

    const result = await scrapeCopartAuctionCalendar(page as unknown as Page, createContext());

    const states = result.days.flatMap((day) => day.entries.map((entry) => entry.auctionState));
    expect(states).toEqual(['live-now', 'later-today', 'upcoming', 'unknown']);
  });

  it('still extracts when the render wait times out', async () => {
    const page = createPage([createEntry({ dayKey: '2026-03-10' })]);
    page.waitForFunction.mockRejectedValue(new Error('timeout'));
    const context = createContext();

    const result = await scrapeCopartAuctionCalendar(page as unknown as Page, context);

    expect(context.logger.warn).toHaveBeenCalledWith(expect.stringContaining('did not render'));
    expect(result.totalEntries).toBe(1);
  });
});
