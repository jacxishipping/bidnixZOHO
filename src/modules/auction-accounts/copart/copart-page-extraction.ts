import type { CopartPageSnapshot } from '../auction-accounts.service';

export type CopartPageTarget = {
  key: string;
  label: string;
  url: string;
};

export async function extractSinglePageSnapshot(
  page: any,
  target: CopartPageTarget,
): Promise<CopartPageSnapshot> {
  return page.evaluate((pageTarget: CopartPageTarget) => {
    const normalize = (value: unknown) =>
      String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim();

    const isG2TodaysAuctions =
      pageTarget.key === 'todays-auctions' &&
      location.hostname.toLowerCase() === 'g2auction.copart.com';

    if (isG2TodaysAuctions) {
      const rowSelectors = [
        '.list-view__row',
        '.auction-lane-container',
        '.widget-container',
        '.lane-widget',
        '[data-auction-id]',
        '[data-sale-id]',
      ];

      const selectorText = (element: Element, selectors: string[]) => {
        for (const selector of selectors) {
          const node = element.querySelector(selector);
          const text = normalize((node as HTMLElement | null)?.innerText ?? node?.textContent);
          if (text) {
            return text;
          }
        }

        return '';
      };

      const extractAuctionLinkMetadata = (links: string[]) => {
        let yardNumber = '';
        let laneName = '';

        for (const link of links) {
          try {
            const parsed = new URL(link, location.origin);
            const auctionId = normalize(parsed.searchParams.get('auctionId'));
            const lane = normalize(parsed.searchParams.get('lane'));

            if (auctionId) {
              yardNumber = yardNumber || auctionId;
            }

            if (lane) {
              laneName = laneName || lane;
            }

            const auctionDetails = normalize(parsed.searchParams.get('auctionDetails'));
            if (auctionDetails && auctionDetails.includes('-')) {
              const separatorIndex = auctionDetails.indexOf('-');

              if (!yardNumber && separatorIndex > 0) {
                yardNumber = normalize(auctionDetails.slice(0, separatorIndex));
              }

              if (!laneName && separatorIndex > 0) {
                laneName = normalize(auctionDetails.slice(separatorIndex + 1));
              }
            }
          } catch {
            // Ignore malformed links.
          }
        }

        return { yardNumber, laneName };
      };

      const candidates = rowSelectors.flatMap((selector) =>
        Array.from(document.querySelectorAll(selector)),
      );
      const rowElements = Array.from(new Set(candidates));

      const rows = rowElements
        .map((element) => {
          const text = normalize((element as HTMLElement).innerText ?? element.textContent);

          const links = Array.from(element.querySelectorAll('a'))
            .map((anchor) => (anchor as HTMLAnchorElement).href)
            .filter(Boolean);
          const images = Array.from(element.querySelectorAll('img'))
            .map((image) => image.getAttribute('src') || image.getAttribute('data-src') || '')
            .map((value) => normalize(value))
            .filter(Boolean);

          const linkMetadata = extractAuctionLinkMetadata(links);
          const yardFromAttributes =
            normalize(
              element.getAttribute('data-auction-id') || element.getAttribute('data-sale-id'),
            ) ||
            normalize(
              selectorText(element, ['[data-uname*="auction-id" i]', '[data-uname*="yard" i]']),
            );
          const laneFromAttributes =
            normalize(element.getAttribute('data-lane')) ||
            normalize(
              selectorText(element, [
                '[data-bind*="Lane" i]',
                '[data-uname*="lane" i]',
                '[class*="lane" i]',
                '.lane-name',
              ]),
            );

          const yardMatch = text.match(/(?:yard|auction\s*id|sale\s*id)\s*[:#]?\s*(\d{2,5})/i);
          const laneMatch = text.match(/\blane\s*[:#]?\s*([A-Za-z0-9-]+)/i);

          const yardNumber =
            yardFromAttributes || linkMetadata.yardNumber || normalize(yardMatch?.[1]);
          const laneName = laneFromAttributes || linkMetadata.laneName || normalize(laneMatch?.[1]);

          const saleName =
            selectorText(element, [
              '.event__name',
              '[data-uname*="branch" i]',
              '[class*="branch" i]',
              '[class*="yard" i]',
              '.location',
              '.branch-name',
            ]) || null;

          const condition = /live\s*right\s*now|join\s*auction|on\s*block|running\s*now/i.test(text)
            ? 'Live Right Now'
            : /later\s*today|upcoming|starts\s*later|preview/i.test(text)
              ? 'Later Today'
              : null;

          const lotNumber = normalize(text.match(/(?:lot\s*#?\s*)(\d{6,})/i)?.[1]);
          const itemNumbers = normalize(
            text.match(/(\d+(?:\s*,\s*\d+)*)\s+items?/i)?.[1] ||
              text.match(/(?:item\s*(?:number|numbers)?)\s*[:#]?\s*([\d,\s-]+)/i)?.[1],
          );
          const saleTime = normalize(
            text.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?(?:\s*[A-Z]{2,4})?)\b/)?.[1],
          );
          const currentBid = normalize(text.match(/\$\s?[\d,]+(?:\.\d{2})?/)?.[0]);

          const primaryUrlFromLinks =
            links.find((link) => link.includes('/g2/auctions.html')) ||
            links.find((link) => link.includes('/g2/#/')) ||
            links.find((link) => link.includes('auctionDetails=')) ||
            links[0] ||
            null;

          const primaryUrl =
            primaryUrlFromLinks ||
            (yardNumber && laneName
              ? `https://g2auction.copart.com/g2/auctions.html?siteLanguage=en&appId=g2&auctionId=${encodeURIComponent(
                  yardNumber,
                )}&lane=${encodeURIComponent(laneName)}`
              : null);

          const viewListUrlFromLinks =
            links.find((link) => link.includes('saleListResult')) || null;

          return {
            values: {
              'Lot #': lotNumber,
              Vehicle: '',
              Conditions: condition ?? '',
              Lane: laneName,
              'Yard number': yardNumber,
              Location: saleName ?? '',
              'Sale name': saleName ?? '',
              'Sale Time': saleTime,
              'Current Bid': currentBid,
              'Item Numbers': itemNumbers,
            } as Record<string, string>,
            primaryUrl,
            viewListUrl: viewListUrlFromLinks,
            imageUrl: images[0] || null,
          };
        })
        .filter(
          (row) =>
            Boolean(row.values['Lane']) ||
            Boolean(row.values['Yard number']) ||
            Boolean(row.values['Sale name']) ||
            Boolean(row.values['Item Numbers']),
        );

      const bodyText = normalize(document.body.innerText);
      const emptyMessage =
        rows.length === 0 &&
        (bodyText.includes('no auctions available') || bodyText.includes('no live auctions'))
          ? 'There are no auctions available at this time.'
          : null;

      return {
        key: pageTarget.key,
        label: pageTarget.label,
        url: location.href,
        headers: [
          'Sale name',
          'Yard number',
          'Lane',
          'Item Numbers',
          'Conditions',
          'Sale Time',
          'Current Bid',
        ],
        rows,
        rowCount: rows.length,
        emptyMessage,
      };
    }

    const tableCandidates = Array.from(document.querySelectorAll('table')).map((table) => {
      const headers = Array.from(table.querySelectorAll('th'))
        .map((th) => normalize(th.textContent))
        .filter(Boolean);
      const rowElements = Array.from(table.querySelectorAll('tr')).filter(
        (tr) => tr.querySelectorAll('td').length > 0,
      );
      const rows = rowElements.map((tr) => {
        const cells = Array.from(tr.querySelectorAll('td')).map((td) => normalize(td.textContent));
        const rowLinks = Array.from(tr.querySelectorAll('a'))
          .map((anchor) => (anchor as HTMLAnchorElement).href)
          .filter(Boolean);
        const rowImages = Array.from(tr.querySelectorAll('img'))
          .map((image) => image.getAttribute('src') || image.getAttribute('data-src') || '')
          .map((value) => normalize(value))
          .filter(Boolean);
        const values: Record<string, string> = {};

        cells.forEach((cell, index) => {
          const header = headers[index] || `Column ${index + 1}`;
          values[header] = cell;
        });

        const joinLink =
          rowLinks.find((l) => l.includes('/auctionWidget/')) ||
          rowLinks.find((l) => l.includes('auctionDashboard'));
        const lotLink = rowLinks.find((l) => l.includes('/lot/'));
        const viewListUrl = rowLinks.find((l) => l.includes('saleListResult')) || null;

        return {
          values,
          primaryUrl: joinLink || lotLink || rowLinks[0] || null,
          viewListUrl,
          imageUrl: rowImages[0] || null,
        };
      });

      return {
        headers,
        rows,
      };
    });

    const bestTable = (() => {
      if (pageTarget.key === 'todays-auctions') {
        const auctionTables = tableCandidates.filter(
          (t) => t.headers.length >= 4 && t.headers.some((h) => /^sale time$/i.test(h)),
        );
        if (auctionTables.length > 0) {
          return {
            headers: auctionTables[0].headers,
            rows: auctionTables.flatMap((t) => t.rows),
          };
        }
      }
      return tableCandidates.sort((left, right) => {
        if (right.rows.length !== left.rows.length) {
          return right.rows.length - left.rows.length;
        }
        return right.headers.length - left.headers.length;
      })[0];
    })();

    // Fallback: extract auction lane cards/sections when no table rows are found.
    // Copart's Today's Auctions page renders lanes as card/div-based layouts.
    let cardRows: Array<{
      values: Record<string, string>;
      primaryUrl: string | null;
      imageUrl: string | null;
    }> = [];
    let cardHeaders: string[] = [];

    const isInvalidTable =
      !bestTable ||
      bestTable.rows.length === 0 ||
      !bestTable.headers.some((h: string) => /lot|lane/i.test(h));

    if (isInvalidTable && pageTarget.key === 'todays-auctions') {
      // Strategy 1: Look for auction lane sections with structured data
      const laneSelectors = [
        '[data-uname="todaysAuctionLaneContent"]',
        '[data-uname="auctionLaneRow"]',
        '.auction-lane-row',
        '.lane-content-row',
        '.auction-row',
        '.lot-row',
        '[class*="auction"][class*="lane"]',
        '[class*="auction"][class*="row"]',
        '[class*="lane"][class*="item"]',
      ];

      let laneElements: Element[] = [];
      for (const selector of laneSelectors) {
        laneElements = Array.from(document.querySelectorAll(selector));
        if (laneElements.length > 0) break;
      }

      // Strategy 2: Look for card-like containers with lot numbers or vehicle info
      if (laneElements.length === 0) {
        const allLinks = Array.from(document.querySelectorAll('a[href*="/lot/"]'));
        const cardContainers = new Set<Element>();
        for (const link of allLinks) {
          // Walk up to find a meaningful card container
          let el: Element | null = link;
          for (let i = 0; i < 5 && el; i++) {
            el = el.parentElement;
            if (el && el.children.length >= 2 && el.getBoundingClientRect().height > 30) {
              cardContainers.add(el);
              break;
            }
          }
        }
        laneElements = Array.from(cardContainers);
      }

      // Strategy 3: Generic section-based extraction – look for repeating sibling
      // elements that contain lot-like data (lot numbers, bid amounts, vehicle text).
      if (laneElements.length === 0) {
        const candidates: Element[] = [];
        const containers = document.querySelectorAll('div, section, ul');
        for (const container of Array.from(containers)) {
          const children = Array.from(container.children);
          if (children.length >= 2 && children.length <= 200) {
            const withLotInfo = children.filter((child) => {
              const text = (child.textContent || '').toLowerCase();
              return (
                /lot\s*#?\s*\d{5,}/.test(text) ||
                /\$[\d,]+/.test(text) ||
                /(lane|auction|bid|join)/i.test(text)
              );
            });
            if (withLotInfo.length >= 2) {
              candidates.push(...withLotInfo);
              break;
            }
          }
        }
        laneElements = candidates;
      }

      if (laneElements.length > 0) {
        cardHeaders = [
          'Lot #',
          'Vehicle',
          'Conditions',
          'Lane',
          'Location',
          'Sale Time',
          'Current Bid',
        ];

        cardRows = laneElements
          .map((element) => {
            const text = normalize(element.textContent);
            const links = Array.from(element.querySelectorAll('a'))
              .map((a) => (a as HTMLAnchorElement).href)
              .filter(Boolean);
            const images = Array.from(element.querySelectorAll('img'))
              .map((img) => img.getAttribute('src') || img.getAttribute('data-src') || '')
              .map((v) => normalize(v))
              .filter(Boolean);
            const joinLink =
              links.find((l) => l.includes('/auctionWidget/')) ||
              links.find((l) => l.includes('auctionDashboard'));
            const lotLink = links.find((l) => l.includes('/lot/')) || links[0] || null;
            const viewListUrl = links.find((l) => l.includes('saleListResult')) || null;

            // Extract lot number from link or text
            const lotFromLink = lotLink?.match(/\/lot\/(\d+)/)?.[1];
            const lotFromText = text.match(/(?:lot\s*#?\s*)(\d{5,})/i)?.[1];
            const lotNumber = lotFromLink || lotFromText || '';

            // Extract bid amount
            const bidMatch = text.match(/\$[\d,]+(?:\.\d{2})?/);
            const currentBid = bidMatch ? bidMatch[0] : '';

            // Detect auction state keywords
            const lowerText = text.toLowerCase();
            let condition = '';
            if (
              /live\s*(right)?\s*now|join\s*auction|bid\s*now|running\s*now|on\s*block/i.test(
                lowerText,
              )
            ) {
              condition = 'Live Right Now';
            } else if (/later\s*today|upcoming|starts\s*later|preview/i.test(lowerText)) {
              condition = 'Later Today';
            }

            // Extract lane number
            const laneMatch = text.match(/lane\s*[:#]?\s*(\w+)/i);
            const lane = laneMatch ? laneMatch[1] : '';

            // Extract time
            const timeMatch = text.match(
              /\b(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?(?:\s*[A-Z]{2,4})?)\b/,
            );
            const saleTime = timeMatch ? timeMatch[1] : '';

            // Extract location (city, ST pattern)
            const locationMatch = text.match(/([A-Z][a-z]+(?:\s[A-Z][a-z]+)*,\s*[A-Z]{2})/);
            const location = locationMatch ? locationMatch[1] : '';

            // Remaining text as vehicle description (strip extracted parts)
            const vehicle = text
              .replace(/lot\s*#?\s*\d+/gi, '')
              .replace(/\$[\d,]+(?:\.\d{2})?/g, '')
              .replace(/lane\s*[:#]?\s*\w+/gi, '')
              .replace(
                /live\s*(right)?\s*now|join\s*auction|bid\s*now|running\s*now|on\s*block/gi,
                '',
              )
              .replace(/later\s*today|upcoming|starts\s*later|preview/gi, '')
              .replace(/\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?(?:\s*[A-Z]{2,4})?/g, '')
              .replace(/\s{2,}/g, ' ')
              .trim()
              .slice(0, 120);

            return {
              values: {
                'Lot #': lotNumber,
                Vehicle: vehicle,
                Conditions: condition,
                Lane: lane,
                Location: location,
                'Sale Time': saleTime,
                'Current Bid': currentBid,
              },
              primaryUrl: joinLink || lotLink,
              viewListUrl,
              imageUrl: images[0] || null,
            };
          })
          .filter((row) => Boolean(row.values['Lot #']) || Boolean(row.values['Lane']));
      }
    }

    const finalRows = cardRows.length > 0 ? cardRows : (bestTable?.rows ?? []);
    const finalHeaders = cardHeaders.length > 0 ? cardHeaders : (bestTable?.headers ?? []);

    const bodyText = normalize(document.body.innerText);
    const showingMatch = bodyText.match(/Showing\s+(\d+)\s+to\s+(\d+)\s+of\s+(\d+)\s+entries/i);
    const noAuctionsAvailable =
      bodyText.includes('There are no auctions available at this time.') && finalRows.length === 0;
    const emptyMessage = noAuctionsAvailable
      ? 'There are no auctions available at this time.'
      : finalRows.length
        ? null
        : null;

    return {
      key: pageTarget.key,
      label: pageTarget.label,
      url: location.href,
      headers: finalHeaders,
      rows: noAuctionsAvailable ? [] : finalRows,
      rowCount: noAuctionsAvailable ? 0 : showingMatch ? Number(showingMatch[3]) : finalRows.length,
      emptyMessage,
    };
  }, target);
}
