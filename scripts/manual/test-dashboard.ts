import puppeteer from 'puppeteer-core';
async function main() {
  const browser = await puppeteer.connect({
    browserWSEndpoint: 'ws://localhost:3100?token=jxbidding-scraper',
  });
  const page = await browser.newPage();
  await page.goto('https://www.copart.com/auctionDashboard', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 5000));

  const html = await page.content();
  console.log('HTML START:', html.substring(0, 300));

  const tables = await page.evaluate(() => document.querySelectorAll('table').length);
  console.log('Tables count:', tables);

  const text = await page.evaluate(() => document.body.innerText);
  console.log('TEXT START: ', text.substring(0, 2000));

  await browser.close();
}
main().catch(console.error);
