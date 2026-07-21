const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');

puppeteer.use(StealthPlugin());

const FALLBACK_BROWSER_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];

function readSession(accountId) {
  const sessionPath = path.resolve(
    process.cwd(),
    'storage',
    'auction-sessions',
    `${accountId}.json`,
  );
  const parsed = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
  return Array.isArray(parsed) ? parsed : (parsed.cookies ?? []);
}

function resolveBrowserExecutablePath() {
  return FALLBACK_BROWSER_PATHS.find((candidatePath) => fs.existsSync(candidatePath));
}

function safeParseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function findImageBearingNodes(value, pathLabel = 'root', hits = []) {
  if (value == null) {
    return hits;
  }

  if (typeof value === 'string') {
    if (/(lotimages|\/lpp\/|heroimage|imageurl|thumb|jpg|jpeg|png|webp)/i.test(value)) {
      hits.push({ path: pathLabel, type: 'string', preview: value.slice(0, 260) });
    }
    return hits;
  }

  if (Array.isArray(value)) {
    if (value.length > 0 && value.every((entry) => typeof entry === 'string')) {
      const imageEntries = value.filter((entry) =>
        /(lotimages|\/lpp\/|heroimage|thumb|jpg|jpeg|png|webp)/i.test(entry),
      );
      if (imageEntries.length > 0) {
        hits.push({
          path: pathLabel,
          type: 'string[]',
          count: imageEntries.length,
          preview: imageEntries.slice(0, 6),
        });
      }
    }

    value
      .slice(0, 25)
      .forEach((entry, index) => findImageBearingNodes(entry, `${pathLabel}[${index}]`, hits));
    return hits;
  }

  if (typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      if (/image|photo|gallery|slider|hero|thumbnail|media/i.test(key)) {
        const preview =
          typeof nested === 'string'
            ? nested.slice(0, 260)
            : Array.isArray(nested)
              ? nested.slice(0, 3)
              : Object.keys(nested || {}).slice(0, 12);
        hits.push({
          path: `${pathLabel}.${key}`,
          type: Array.isArray(nested) ? 'array' : typeof nested,
          preview,
        });
      }

      findImageBearingNodes(nested, `${pathLabel}.${key}`, hits);
    }
  }

  return hits;
}

async function main() {
  const accountId = process.argv[2] || '9b56d564-9965-466c-9910-ff61ccc3c7ab';
  const lotNumber = process.argv[3] || '45445836';
  const lotUrl = `https://www.copart.com/lot/${lotNumber}`;
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: resolveBrowserExecutablePath(),
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  const networkFindings = [];
  const requestFindings = [];

  page.on('requestfinished', (request) => {
    const url = request.url();
    if (!/lot|image|photo|media|vin|hero|thumbnail|carousel|data|member/i.test(url)) {
      return;
    }

    requestFindings.push({
      url,
      method: request.method(),
      resourceType: request.resourceType(),
    });
  });

  page.on('response', async (response) => {
    const url = response.url();
    const request = response.request();
    const resourceType = request.resourceType();
    if (!['xhr', 'fetch'].includes(resourceType)) {
      return;
    }

    const contentType = response.headers()['content-type'] || '';
    if (response.status() >= 300 && response.status() < 400) {
      return;
    }

    if (contentType.includes('application/json')) {
      let text;
      try {
        text = await response.text();
      } catch {
        return;
      }

      const json = safeParseJson(text);
      if (json) {
        const hits = findImageBearingNodes(json).slice(0, 20);
        const isLotLike =
          typeof json === 'object' &&
          json !== null &&
          /(lot|image|photo|media|vin|yard|auction)/i.test(
            JSON.stringify(Object.keys(json)).slice(0, 300),
          );
        if (hits.length > 0 || isLotLike) {
          networkFindings.push({
            url,
            resourceType,
            contentType,
            topLevelKeys:
              typeof json === 'object' && json !== null && !Array.isArray(json)
                ? Object.keys(json).slice(0, 30)
                : [],
            hits,
          });
        }
      }
      return;
    }
  });

  await page.setCookie(...readSession(accountId));
  try {
    await page.goto(lotUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  } catch {
    // Copart keeps long-lived requests open; inspect the page state even when navigation timing is noisy.
  }

  try {
    await page.waitForSelector('body', { timeout: 15000 });
  } catch {
    // Ignore and inspect whatever the browser has rendered so far.
  }

  await new Promise((resolve) => setTimeout(resolve, 10000));

  const pageInspection = await page.evaluate(() => {
    const normalize = (value) =>
      String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    const globalCandidates = [
      'appInit',
      'lotDetails',
      'dynamicLotDetails',
      'imageData',
      'imageList',
      'lotImageData',
      'imageCarouselData',
      'ngAppConfig',
    ];
    const collectImagePaths = (value, currentPath = 'root', hits = [], depth = 0) => {
      if (depth > 4 || value == null) {
        return hits;
      }

      if (typeof value === 'string') {
        if (/(lotimages|\/lpp\/|heroimage|imageurl|thumb|jpg|jpeg|png|webp)/i.test(value)) {
          hits.push({ path: currentPath, preview: value.slice(0, 220) });
        }
        return hits;
      }

      if (Array.isArray(value)) {
        value
          .slice(0, 15)
          .forEach((entry, index) =>
            collectImagePaths(entry, `${currentPath}[${index}]`, hits, depth + 1),
          );
        return hits;
      }

      if (typeof value === 'object') {
        Object.entries(value)
          .slice(0, 40)
          .forEach(([key, nestedValue]) => {
            if (/image|photo|gallery|hero|thumbnail|carousel|slider/i.test(key)) {
              hits.push({
                path: `${currentPath}.${key}`,
                preview:
                  typeof nestedValue === 'string'
                    ? nestedValue.slice(0, 220)
                    : Array.isArray(nestedValue)
                      ? `array(${nestedValue.length})`
                      : typeof nestedValue,
              });
            }
            collectImagePaths(nestedValue, `${currentPath}.${key}`, hits, depth + 1);
          });
      }

      return hits;
    };
    const scripts = Array.from(document.scripts)
      .map((script, index) => ({
        index,
        id: script.id || null,
        type: script.type || null,
        text: script.textContent || '',
      }))
      .filter((script) =>
        /image|photo|gallery|hero|thumbnail|lotimages|\/lpp\//i.test(script.text),
      );

    const scriptSummaries = scripts.slice(0, 12).map((script) => ({
      index: script.index,
      id: script.id,
      type: script.type,
      matches: Array.from(
        new Set(
          script.text.match(
            /https?:\/\/[^"'\s]+?(?:lotimages|\/lpp\/)[^"'\s]+?(?:jpg|jpeg|png|webp)(?:\?[^"'\s]*)?/gi,
          ) || [],
        ),
      ).slice(0, 10),
      preview: normalize(script.text).slice(0, 600),
    }));

    const windowKeys = Object.keys(window).filter((key) =>
      /image|photo|gallery|hero|lot|carousel|appinit|dynamic/i.test(key),
    );
    const stateCandidates = windowKeys.slice(0, 40).map((key) => {
      const value = window[key];
      return {
        key,
        type: Array.isArray(value) ? 'array' : typeof value,
        preview:
          typeof value === 'string'
            ? value.slice(0, 260)
            : Array.isArray(value)
              ? value.slice(0, 3)
              : value && typeof value === 'object'
                ? Object.keys(value).slice(0, 16)
                : String(value),
      };
    });

    const globalState = globalCandidates
      .filter((key) => Object.prototype.hasOwnProperty.call(window, key))
      .map((key) => {
        const value = window[key];
        return {
          key,
          type: Array.isArray(value) ? 'array' : typeof value,
          preview:
            typeof value === 'string'
              ? value.slice(0, 260)
              : Array.isArray(value)
                ? value.slice(0, 3)
                : value && typeof value === 'object'
                  ? Object.keys(value).slice(0, 40)
                  : String(value),
          imageHits: collectImagePaths(value).slice(0, 40),
        };
      });

    const galleryNodes = Array.from(
      document.querySelectorAll(
        '[class*="gallery"], [class*="carousel"], [class*="slider"], [data-uname*="image"], [data-uname*="photo"]',
      ),
    )
      .slice(0, 25)
      .map((node) => ({
        tag: node.tagName,
        className: node.className,
        dataUname: node.getAttribute('data-uname'),
        text: normalize(node.textContent).slice(0, 180),
        attrs: node.getAttributeNames().reduce((acc, name) => {
          acc[name] = node.getAttribute(name);
          return acc;
        }, {}),
      }));

    return {
      title: document.title,
      url: location.href,
      scriptSummaries,
      scriptSources: Array.from(document.scripts)
        .map((script) => script.src)
        .filter(Boolean)
        .slice(0, 40),
      windowKeys,
      stateCandidates,
      globalState,
      galleryNodes,
      htmlMatches: Array.from(
        new Set(
          document.documentElement.innerHTML.match(
            /https?:\/\/[^"'\s]+?(?:lotimages|\/lpp\/)[^"'\s]+?(?:jpg|jpeg|png|webp)(?:\?[^"'\s]*)?/gi,
          ) || [],
        ),
      ).slice(0, 20),
      bodyTextSnippets: document.body.innerText
        .split('\n')
        .map((line) => normalize(line))
        .filter(Boolean)
        .filter((line) => /image|photo|view all|360|walkaround/i.test(line))
        .slice(0, 30),
      bodyPreview: normalize(document.body.innerText).slice(0, 1200),
    };
  });

  const output = {
    accountId,
    lotNumber,
    inspectedAt: new Date().toISOString(),
    pageInspection,
    requestFindings: requestFindings.slice(0, 120),
    networkFindings: networkFindings.slice(0, 20),
  };

  const outputPath = path.resolve(
    process.cwd(),
    'storage',
    `copart-gallery-inspection-${lotNumber}.json`,
  );
  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), 'utf8');
  console.log(outputPath);
  await browser.close();
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
});
