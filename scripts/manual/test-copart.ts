import puppeteer from 'puppeteer-extra';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

async function main() {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  const page = await browser.newPage();
  await page.goto('https://www.copart.com/todaysAuction', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 5000)); //(5000);
  const html = await page.content();
  console.log(html.substring(0, 500));

  const text = await page.evaluate(() => {
    return document.body.innerText;
  });
  console.log('TEXT START: ', text.substring(0, 2000));

  const lanes = await page.evaluate(() => {
    return Array.from(
      document.querySelectorAll(
        '[data-uname="todaysAuctionLaneContent"], .auction-lane-row, .auction-row, .lane-row, [class*="auction"][class*="lane"]',
      ),
    ).length;
  });
  console.log('Found lanes strategy 1 count: ', lanes);

  const anyAuctions = text.includes('todays-auctions') || text.includes('Auctions');
  console.log('Includes Auctions?', anyAuctions);

  console.log(
    'Table headers:',
    await page.evaluate(() => {
      return Array.from(document.querySelectorAll('th')).map((th) => th.innerText);
    }),
  );

  const allClasses = await page.evaluate(() => {
    const set = new Set();
    document.querySelectorAll('div').forEach((d) => {
      if (d.className && typeof d.className === 'string') {
        d.className.split(' ').forEach((c) => set.add(c));
      }
    });
    return Array.from(set).filter(
      (c: any) => c.toLowerCase().includes('auction') || c.toLowerCase().includes('lane'),
    );
  });
  console.log('Classes with auction/lane:', allClasses);

  await browser.close();
}
main().catch(console.error);
