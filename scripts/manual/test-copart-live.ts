import puppeteer from 'puppeteer-core';
async function main() {
  const browser = await puppeteer.connect({
    browserWSEndpoint: 'ws://localhost:3100?token=jxbidding-scraper',
  });
  const page = await browser.newPage();
  await page.goto('https://www.copart.com/todaysAuction', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 5000));
  const text = await page.evaluate(() => document.body.innerText);
  console.log(
    "Text includes 'no auctions available at this time':",
    text.includes('no auctions available at this time'),
  );
  console.log('Text starts with:', text.substring(0, 500));
  await browser.close();
}
main().catch(console.error);
