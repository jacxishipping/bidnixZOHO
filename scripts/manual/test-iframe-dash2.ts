import puppeteer from 'puppeteer-core';
async function main() {
  const browser = await puppeteer.connect({
    browserWSEndpoint: 'ws://localhost:3100?token=jxbidding-scraper',
  });
  const page = await browser.newPage();
  await page.goto('https://www.copart.com/auctionDashboard', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 15000));

  const frames = page.frames();
  for (const frame of frames) {
    if (
      frame.url().includes('g2auction') ||
      frame.url().includes('auctionDashboard') ||
      frame.url().includes('copart.com')
    ) {
      console.log('Found frame:', frame.url());
      const info = await frame.evaluate(() => {
        return {
          text: document.body.innerText.substring(0, 1000),
          lotMatches: document.body.innerText.match(/lot/gi)?.length || 0,
          laneMatches: document.body.innerText.match(/lane/gi)?.length || 0,
          htmlPieces: Array.from(
            document.querySelectorAll('.auction-lane-row, [data-uname*="auction"], td'),
          )
            .map((e) => e.textContent?.trim() || '')
            .filter(Boolean)
            .slice(0, 20),
        };
      });
      console.log('Info:', info);
    }
  }

  await browser.close();
}
main().catch(console.error);
