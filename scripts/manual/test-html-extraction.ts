import puppeteer from 'puppeteer-core';
async function main() {
  const browser = await puppeteer.connect({
    browserWSEndpoint: 'ws://localhost:3100?token=jxbidding-scraper',
  });
  const page = await browser.newPage();
  await page.goto('https://www.copart.com/todaysAuction', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 5000));

  const result = await page.evaluate(() => {
    // exact logic from script
    const normalize = (value: any) =>
      String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    const tableCandidates = Array.from(document.querySelectorAll('table')).map((table) => {
      const headers = Array.from(table.querySelectorAll('th'))
        .map((th) => normalize(th.textContent))
        .filter(Boolean);
      const rowElements = Array.from(table.querySelectorAll('tr')).filter(
        (tr) => tr.querySelectorAll('td').length > 0,
      );
      const rows = rowElements.map((tr) => {
        const cells = Array.from(tr.querySelectorAll('td')).map((td) => normalize(td.textContent));
        return { cells };
      });
      return { headers, rows };
    });

    // Fallback:
    let laneElements: Element[] = [];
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
    for (const selector of laneSelectors) {
      laneElements = Array.from(document.querySelectorAll(selector));
      if (laneElements.length > 0) break;
    }

    // strategy 2
    if (laneElements.length === 0) {
      const allLinks = Array.from(document.querySelectorAll('a[href*="/lot/"]'));
      const cardContainers = new Set<Element>();
      for (const link of allLinks) {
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

    // strategy 3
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

    const elementsContent = laneElements.map((e) =>
      e.textContent ? normalize(e.textContent) : '',
    );

    return {
      tableCandidates,
      laneElementsCount: laneElements.length,
      elementsContent: elementsContent.slice(0, 3),
    };
  });

  console.log(JSON.stringify(result, null, 2));

  await browser.close();
}
main().catch(console.error);
