import puppeteer from 'puppeteer-core';
async function main() {
  const browser = await puppeteer.connect({
    browserWSEndpoint: 'ws://localhost:3100?token=jxbidding-scraper',
  });
  const page = await browser.newPage();
  await page.goto('https://www.copart.com/todaysAuction', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 5000));
  const html = await page.content();
  console.log(html.substring(0, 500));

  const text = await page.evaluate(() => document.body.innerText);
  console.log('TEXT START: ', text.substring(0, 2000));

  const lanes = await page.evaluate(() => {
    return Array.from(
      document.querySelectorAll(
        '[data-uname="todaysAuctionLaneContent"], .auction-lane-row, .auction-row, .lane-row, [class*="auction"][class*="lane"], .p-datatable-tbody > tr',
      ),
    ).length;
  });
  console.log('Found lanes strategy 1 count: ', lanes);

  console.log(
    'Table headers:',
    await page.evaluate(() => {
      return Array.from(document.querySelectorAll('th')).map((th) => th.innerText);
    }),
  );

  const tables = await page.evaluate(() => document.querySelectorAll('table').length);
  console.log('Tables count:', tables);

  const allClasses = await page.evaluate(() => {
    const set = new Set();
    document.querySelectorAll('div').forEach((d) => {
      if (typeof d.className === 'string') d.className.split(' ').forEach((c) => set.add(c));
    });
    return Array.from(set).filter(
      (c: any) => c.toLowerCase().includes('auction') || c.toLowerCase().includes('lane'),
    );
  });
  console.log('Classes with auction/lane:', allClasses.slice(0, 10));

  await browser.close();
}
main().catch(console.error);
