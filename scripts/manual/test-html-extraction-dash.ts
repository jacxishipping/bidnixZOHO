import puppeteer from 'puppeteer-core';
async function main() {
  const browser = await puppeteer.connect({
    browserWSEndpoint: 'ws://localhost:3100?token=jxbidding-scraper',
  });
  const page = await browser.newPage();
  await page.goto('https://www.copart.com/auctionDashboard', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 5000));

  const result = await page.evaluate(() => {
    // extract all iframe srcs
    const iframes = Array.from(document.querySelectorAll('iframe')).map((i) => i.src);
    const divs = Array.from(document.querySelectorAll('div'))
      .filter((d) => d.className.includes('auction'))
      .map((d) => d.className);
    const text = document.body.innerText.substring(0, 1000);
    return { iframes, divs: divs.slice(0, 10), textLength: document.body.innerText.length, text };
  });

  console.log(JSON.stringify(result, null, 2));

  await browser.close();
}
main().catch(console.error);
