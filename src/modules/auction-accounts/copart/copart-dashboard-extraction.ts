import type { Page } from 'puppeteer';

import type {
  CopartDashboardCounter,
  CopartDetectedModule,
  CopartSelectorHit,
} from '../auction-accounts.service';

type CopartExtractionSnapshot = {
  summary: string;
  accountName: string | null;
  greeting: string | null;
  selectorHits: CopartSelectorHit[];
  modules: CopartDetectedModule[];
  dashboardCounters: CopartDashboardCounter[];
  visibleSections: string[];
};

const normalizeExtractedData = (value: string) => value.replace(/\s+/g, ' ').trim();

export async function extractDashboardData(
  page: Page,
  extractionSelectors: string[],
): Promise<CopartExtractionSnapshot> {
  const extractedDataRaw = await page.evaluate((selectors: string[]) => {
    const normalize = (value: unknown) =>
      String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    const collectText = (nodes: Element[]) =>
      nodes.map((node) => normalize(node.textContent)).filter(Boolean);
    const isUsefulName = (value: string) => {
      const normalized = value.toLowerCase();

      if (!value || value.length < 3 || value.length > 80) {
        return false;
      }

      return ![
        'dashboard',
        'logout',
        'sign out',
        'watchlist',
        'search vehicles',
        'my bids',
        'lots won',
        'auctions',
        'payments',
        'help center',
      ].some((entry) => normalized.includes(entry));
    };

    const selectorHits = selectors
      .map((selector) => ({
        selector,
        value: normalize(document.querySelector(selector)?.textContent),
      }))
      .filter((entry) => entry.value)
      .slice(0, 3);

    const anchors = Array.from(document.querySelectorAll('a')).map((anchor) => ({
      text: normalize(anchor.textContent),
      href: normalize((anchor as HTMLAnchorElement).href),
      aria: normalize(anchor.getAttribute('aria-label')).toLowerCase(),
    }));

    const headings = collectText(
      Array.from(document.querySelectorAll('h1, h2, h3, [role="heading"]')),
    );
    const bodyText = normalize(document.body.innerText).toLowerCase();
    const greeting = headings.find((heading) => heading.startsWith('Hi,'));
    const greetingName = greeting ? normalize(greeting.replace(/^Hi,\s*/i, '')) : null;
    const accountNameCandidates = Array.from(
      new Set([
        ...collectText(
          Array.from(
            document.querySelectorAll(
              'button[data-uname="userMenuDropdown"], a[data-uname="userMenuDropdown"]',
            ),
          ),
        ),
        ...collectText(
          Array.from(
            document.querySelectorAll(
              '[class*="user-name"], [class*="username"], [class*="account-name"], [class*="profile-name"]',
            ),
          ),
        ),
        ...collectText(Array.from(document.querySelectorAll('.ng-star-inserted'))),
      ]),
    );
    const accountName =
      accountNameCandidates.find((value) => isUsefulName(value)) ??
      (greetingName && isUsefulName(greetingName) ? greetingName : null);

    const hasFeature = (patterns: string[]) =>
      anchors.some((anchor) =>
        patterns.some(
          (pattern) =>
            anchor.text.toLowerCase().includes(pattern) ||
            anchor.href.toLowerCase().includes(pattern) ||
            anchor.aria.includes(pattern),
        ),
      ) || patterns.some((pattern) => bodyText.includes(pattern));

    const findUrl = (patterns: string[]) => {
      const matches = anchors.filter((anchor) =>
        patterns.some(
          (pattern) =>
            anchor.text.toLowerCase().includes(pattern) ||
            anchor.href.toLowerCase().includes(pattern) ||
            anchor.aria.includes(pattern),
        ),
      );
      const directMatch = matches.find((anchor) => Boolean(anchor.href));
      return directMatch?.href || matches[0]?.href || null;
    };

    const featureChecks = [
      { key: 'dashboard', label: 'Dashboard', patterns: ['/dashboard', 'dashboard'] },
      {
        key: 'vehicle-search',
        label: 'Vehicle Search',
        patterns: ['vehicle finder', 'search vehicles', '/vehiclefinder'],
      },
      {
        key: 'auctions',
        label: 'Auctions',
        patterns: [
          "today's auctions",
          'auction calendar',
          'join auctions',
          '/todaysauction',
          '/auctioncalendar',
          '/auctiondashboard',
        ],
      },
      { key: 'bids', label: 'Bids', patterns: ['my bids', 'bid status', '/mybids'] },
      {
        key: 'lots',
        label: 'Lots',
        patterns: [
          'lots won',
          'lots lost',
          "driver's seat",
          '/lotswon',
          '/lotslost',
          '/driverseat/mylots',
        ],
      },
      { key: 'watchlist', label: 'Watchlist', patterns: ['watchlist', '/watchlist'] },
      {
        key: 'saved-searches',
        label: 'Saved Searches',
        patterns: ['saved searches', '/savedsearch'],
      },
      {
        key: 'payments',
        label: 'Payments',
        patterns: ['payments due', 'payment history', '/member-payments'],
      },
    ];

    const modules = featureChecks.map((feature) => ({
      key: feature.key,
      label: feature.label,
      available: hasFeature(feature.patterns),
      url: findUrl(feature.patterns),
    }));

    const dashboardCounters = anchors
      .filter(
        (anchor) =>
          /\b(open items|outbid|winning|won|lost|today|tomorrow|this week|later)\b/i.test(
            anchor.text,
          ) && /\([^)]*\)/.test(anchor.text),
      )
      .slice(0, 8)
      .map((anchor) => {
        const match = anchor.text.match(/^(.*?)\s*\((.*?)\)$/);
        return {
          label: normalize(match?.[1] ?? anchor.text),
          value: normalize(match?.[2] ?? ''),
          url: anchor.href || null,
        };
      });

    const highlightedSections = headings
      .filter((heading) =>
        ['Finances', 'Auctions', 'To do list', 'Recommended for you', 'Bids', 'Watchlist'].includes(
          heading,
        ),
      )
      .slice(0, 6);

    const summaryParts = [] as string[];

    if (greeting) {
      summaryParts.push(greeting);
    }

    if (accountName && accountName !== greetingName) {
      summaryParts.push(`Account: ${accountName}`);
    }

    if (selectorHits.length > 0) {
      summaryParts.push(
        `Key metrics: ${selectorHits.map((entry) => `${entry.selector}=${entry.value}`).join(', ')}`,
      );
    }

    const enabledFeatures = modules
      .filter((module) => module.available)
      .map((module) => module.label.toLowerCase());
    if (enabledFeatures.length > 0) {
      summaryParts.push(`Access confirmed: ${enabledFeatures.join(', ')}`);
    }

    if (dashboardCounters.length > 0) {
      summaryParts.push(
        `Dashboard stats: ${dashboardCounters.map((counter) => `${counter.label} (${counter.value})`).join(', ')}`,
      );
    }

    if (highlightedSections.length > 0) {
      summaryParts.push(`Visible sections: ${highlightedSections.join(', ')}`);
    }

    return {
      summary:
        summaryParts.length > 0
          ? summaryParts.join(' | ')
          : 'Authenticated dashboard loaded, but no known auction, lot, bid, or search modules were detected.',
      accountName,
      greeting: greeting ?? null,
      selectorHits,
      modules,
      dashboardCounters,
      visibleSections: highlightedSections,
    };
  }, extractionSelectors);

  return {
    summary: normalizeExtractedData(extractedDataRaw.summary),
    accountName: extractedDataRaw.accountName,
    greeting: extractedDataRaw.greeting,
    selectorHits: extractedDataRaw.selectorHits,
    modules: extractedDataRaw.modules,
    dashboardCounters: extractedDataRaw.dashboardCounters,
    visibleSections: extractedDataRaw.visibleSections,
  };
}
