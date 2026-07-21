import puppeteer from 'puppeteer-core';
async function main() {
  const browser = await puppeteer.connect({
    browserWSEndpoint: 'ws://localhost:3100?token=jxbidding-scraper',
  });
  const page = await browser.newPage();
  await page.goto('https://www.copart.com/auctionDashboard', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 5000));

  const frames = page.frames();
  for (const frame of frames) {
    if (frame.url().includes('g2auction')) {
      console.log('Found frame:');
      const text = await frame.evaluate(() => document.body.innerText.substring(0, 500));
      console.log(text);

      const divs = await frame.evaluate(() =>
        Array.from(document.querySelectorAll('div'))
          .filter((d) => d.className.includes('lane') || d.className.includes('auction'))
          .map((d) => d.className)
          .slice(0, 5),
      );
      console.log('divs classes:', divs);

      const tables = await frame.evaluate(() => document.querySelectorAll('table').length);
      console.log('tables:', tables);
    }
  }

  await browser.close();
}
main().catch(console.error);
