import type { Page } from 'puppeteer';

import { JSDOM } from 'jsdom';

import { extractDashboardData } from './copart-dashboard-extraction';

const runExtraction = async (html: string, bodyText: string, selectors: string[] = []) => {
  const dom = new JSDOM(html, { url: 'https://www.copart.com/dashboard' });
  const { window } = dom;

  Object.defineProperty(window.document.body, 'innerText', {
    configurable: true,
    value: bodyText,
  });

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
      evaluate: jest.fn(async (fn: (input: string[]) => unknown, input: string[]) => fn(input)),
    } as unknown as Page;

    return await extractDashboardData(page, selectors);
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

describe('extractDashboardData', () => {
  it('summarizes the account, metrics, modules, counters and sections', async () => {
    const result = await runExtraction(
      [
        '<h1>Hi, Jane Doe</h1>',
        '<span id="metric">12 open items</span>',
        '<button data-uname="userMenuDropdown">ACME Dealer</button>',
        '<a href="/dashboard">Dashboard</a>',
        '<a href="/mybids">My Bids</a>',
        '<a href="/watchlist">Watchlist</a>',
        '<a href="/todaysauction">Open items (5)</a>',
        '<h2>Auctions</h2>',
        '<h2>Finances</h2>',
      ].join(''),
      'dashboard auctions my bids watchlist',
      ['#metric', '.missing'],
    );

    expect(result.greeting).toBe('Hi, Jane Doe');
    expect(result.accountName).toBe('ACME Dealer');
    expect(result.selectorHits).toEqual([{ selector: '#metric', value: '12 open items' }]);
    expect(result.visibleSections).toEqual(['Auctions', 'Finances']);
    expect(result.dashboardCounters).toEqual([
      { label: 'Open items', value: '5', url: 'https://www.copart.com/todaysauction' },
    ]);
    expect(result.modules).toEqual(
      expect.arrayContaining([
        {
          key: 'dashboard',
          label: 'Dashboard',
          available: true,
          url: 'https://www.copart.com/dashboard',
        },
        {
          key: 'auctions',
          label: 'Auctions',
          available: true,
          url: 'https://www.copart.com/todaysauction',
        },
        { key: 'bids', label: 'Bids', available: true, url: 'https://www.copart.com/mybids' },
        {
          key: 'watchlist',
          label: 'Watchlist',
          available: true,
          url: 'https://www.copart.com/watchlist',
        },
        { key: 'payments', label: 'Payments', available: false, url: null },
      ]),
    );
    expect(result.summary).toBe(
      'Hi, Jane Doe | Account: ACME Dealer | Key metrics: #metric=12 open items | Access confirmed: dashboard, auctions, bids, watchlist | Dashboard stats: Open items (5) | Visible sections: Auctions, Finances',
    );
  });

  it('falls back to the greeting name and rejects navigation labels as account names', async () => {
    const result = await runExtraction(
      '<h1>Hi, Bob</h1><div class="user-name">Dashboard</div>',
      "today's auctions",
    );

    expect(result.accountName).toBe('Bob');
    expect(result.greeting).toBe('Hi, Bob');
    expect(result.summary).toBe('Hi, Bob | Access confirmed: auctions');
  });

  it('uses the default summary when nothing recognizable is present', async () => {
    const result = await runExtraction('<p>Hello</p>', 'hello');

    expect(result).toEqual({
      summary:
        'Authenticated dashboard loaded, but no known auction, lot, bid, or search modules were detected.',
      accountName: null,
      greeting: null,
      selectorHits: [],
      modules: expect.arrayContaining([
        { key: 'dashboard', label: 'Dashboard', available: false, url: null },
      ]),
      dashboardCounters: [],
      visibleSections: [],
    });
  });

  it('caps selector hits at three and skips empty matches', async () => {
    const result = await runExtraction(
      [
        '<span id="a">one</span>',
        '<span id="b">two</span>',
        '<span id="c">three</span>',
        '<span id="d">four</span>',
      ].join(''),
      '',
      ['#a', '#missing', '#b', '#c', '#d'],
    );

    expect(result.selectorHits).toEqual([
      { selector: '#a', value: 'one' },
      { selector: '#b', value: 'two' },
      { selector: '#c', value: 'three' },
    ]);
  });

  it('prefers anchors with a real href and matches aria labels', async () => {
    const result = await runExtraction(
      [
        '<a>Payments</a>',
        '<a href="/member-payments">Payments due</a>',
        '<a aria-label="Saved Searches" href="/x">Go</a>',
      ].join(''),
      '',
    );

    expect(result.modules).toEqual(
      expect.arrayContaining([
        {
          key: 'payments',
          label: 'Payments',
          available: true,
          url: 'https://www.copart.com/member-payments',
        },
        {
          key: 'saved-searches',
          label: 'Saved Searches',
          available: true,
          url: 'https://www.copart.com/x',
        },
      ]),
    );
  });
});
