#!/usr/bin/env node

const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const bcrypt = require('bcrypt');
const puppeteer = require('puppeteer');
const puppeteerCore = require('puppeteer-core');
const { PrismaClient } = require('@prisma/client');

const ACCESS_COOKIE_NAME = 'jxbidding_access_token';
const REFRESH_COOKIE_NAME = 'jxbidding_refresh_token';
const DEFAULT_PROXY_TARGET_URL = 'https://example.com/';

function parseArgs(argv) {
  const options = {
    envFile: '.env',
    headless: process.env.JXBIDDING_HEADLESS !== 'false',
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--env-file') {
      const value = argv[index + 1];
      if (!value) {
        throw new Error('--env-file requires a path');
      }
      options.envFile = value;
      index += 1;
      continue;
    }

    if (arg === '--headed') {
      options.headless = false;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

function parseEnvFile(filePath) {
  const resolvedPath = path.resolve(filePath);
  const content = fs.readFileSync(resolvedPath, 'utf8');
  const env = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const separatorIndex = line.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    env[key] = value;
  }

  return env;
}

function resolveFrontendUrl(env) {
  return (process.env.FRONTEND_URL || env.FRONTEND_URL || 'http://127.0.0.1:3000').replace(
    /\/$/,
    '',
  );
}

function resolveBrowserFrontendUrl(frontendUrl, browserlessWsEndpoint, env) {
  if (!browserlessWsEndpoint) {
    return frontendUrl;
  }

  try {
    const parsed = new URL(frontendUrl);
    if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
      return (
        process.env.BROWSER_FRONTEND_URL ||
        env.BROWSER_FRONTEND_URL ||
        'http://frontend:3000'
      ).replace(/\/$/, '');
    }
  } catch {
    return frontendUrl;
  }

  return frontendUrl;
}

function resolveBrowserlessWsEndpoint(env) {
  const configuredUrl =
    process.env.BROWSERLESS_WS_URL || env.BROWSERLESS_WS_URL || env.BROWSERLESS_URL;

  if (!configuredUrl) {
    return null;
  }

  let wsUrl;

  try {
    wsUrl = new URL(configuredUrl);
  } catch {
    return null;
  }

  if (wsUrl.hostname === 'browserless') {
    wsUrl.hostname = process.env.BROWSERLESS_HOST || env.BROWSERLESS_BIND_HOST || '127.0.0.1';
    wsUrl.port = process.env.BROWSERLESS_PORT || '3100';
  }

  if (!wsUrl.port) {
    wsUrl.port = process.env.BROWSERLESS_PORT || '3100';
  }

  const token = process.env.BROWSERLESS_TOKEN || env.BROWSERLESS_TOKEN;

  if (token) {
    wsUrl.searchParams.set('token', token);
  }

  return wsUrl.toString();
}

function resolveDatabaseUrl(env) {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  if (env.DATABASE_URL && !env.DATABASE_URL.includes('@postgres:')) {
    return env.DATABASE_URL;
  }

  const user = env.POSTGRES_USER || 'postgres';
  const password = env.POSTGRES_PASSWORD || 'postgres';
  const database = env.POSTGRES_DB || 'auction_management';
  const host = process.env.SMOKE_POSTGRES_HOST || '127.0.0.1';
  const port = process.env.SMOKE_POSTGRES_PORT || '5432';

  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}?schema=public`;
}

async function ensureOk(response, label) {
  if (response.ok) {
    return;
  }

  const body = await response.text();
  throw new Error(`${label} failed with ${response.status}: ${body}`);
}

async function bootstrapDealer(prisma, email, password) {
  const hashedPassword = await bcrypt.hash(password, 10);

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      name: 'Docker Browser Dealer',
      password: hashedPassword,
      role: 'dealer',
      emailVerifiedAt: new Date(),
    },
    create: {
      name: 'Docker Browser Dealer',
      email,
      password: hashedPassword,
      role: 'dealer',
      emailVerifiedAt: new Date(),
    },
  });

  const existingDealer = await prisma.dealer.findFirst({
    where: { ownerId: user.id },
    select: { id: true },
  });

  const dealer = existingDealer
    ? await prisma.dealer.update({
        where: { id: existingDealer.id },
        data: {
          name: 'Docker Browser Smoke Dealer',
          deletedAt: null,
        },
      })
    : await prisma.dealer.create({
        data: {
          ownerId: user.id,
          name: 'Docker Browser Smoke Dealer',
        },
      });

  return { user, dealer };
}

async function clearAppSession(page, frontendUrl) {
  await page.goto(frontendUrl, { waitUntil: 'domcontentloaded' });

  const cookies = await page.cookies(frontendUrl);
  const authCookies = cookies.filter(
    (cookie) => cookie.name === ACCESS_COOKIE_NAME || cookie.name === REFRESH_COOKIE_NAME,
  );

  if (authCookies.length > 0) {
    await page.deleteCookie(
      ...authCookies.map((cookie) => ({
        name: cookie.name,
        url: frontendUrl,
      })),
    );
  }

  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
}

async function login(page, frontendUrl, email, password) {
  await clearAppSession(page, frontendUrl);
  await page.goto(`${frontendUrl}/login`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('#email');
  await page.type('#email', email);
  await page.type('#password', password);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname !== '/login', { timeout: 60000 });
  await page.waitForSelector('nav[aria-label="Primary navigation"]', { timeout: 60000 });
}

async function overwriteAccessCookie(page, frontendUrl, cookie) {
  const cookieUrl = new URL(frontendUrl);

  await page.setCookie({
    name: ACCESS_COOKIE_NAME,
    value: 'expired-access-token',
    url: cookieUrl.origin,
    path: cookie.path || '/',
    httpOnly: true,
    secure: Boolean(cookie.secure),
    sameSite: cookie.sameSite || 'Lax',
    expires: Math.floor(Date.now() / 1000) + 600,
  });
}

async function assertActivitySurvivesRefresh(page, frontendUrl) {
  await page.goto(`${frontendUrl}/activity`, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => window.location.pathname === '/activity', { timeout: 60000 });
  await page.waitForFunction(
    () => {
      const heading = document.querySelector('h1');
      return heading && /activity/i.test(heading.textContent || '');
    },
    { timeout: 60000 },
  );
}

async function assertProxyPath(page, frontendUrl, proxyTargetUrl) {
  const proxyUrl = `${frontendUrl}/api/v1/proxy?url=${encodeURIComponent(proxyTargetUrl)}&session=`;
  await page.goto(proxyUrl, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => document.title.length > 0, { timeout: 60000 });
  const title = await page.title();
  assert.match(title, /example domain/i, 'expected the proxied page to load Example Domain');
  return { proxyUrl, title };
}

async function openBrowser(options, env) {
  const browserlessEndpoint = resolveBrowserlessWsEndpoint(env);

  if (browserlessEndpoint) {
    try {
      return {
        browser: await puppeteerCore.connect({ browserWSEndpoint: browserlessEndpoint }),
        browserlessEndpoint,
      };
    } catch (error) {
      console.warn(
        `Browserless connection failed, falling back to local Chromium: ${error.message || error}`,
      );
    }
  }

  return {
    browser: await puppeteer.launch({
      headless: options.headless,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    }),
    browserlessEndpoint: null,
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const env = parseEnvFile(options.envFile);
  const frontendUrl = resolveFrontendUrl(env);
  const databaseUrl = resolveDatabaseUrl(env);
  const proxyTargetUrl =
    process.env.PROXY_TEST_TARGET_URL || env.PROXY_TEST_TARGET_URL || DEFAULT_PROXY_TARGET_URL;
  const timestamp = Date.now();
  const email = `docker-browser-dealer-${timestamp}@example.com`;
  const password = 'DockerBrowser123!';

  const healthResponse = await fetch(`${frontendUrl}/login`, { method: 'HEAD' });
  await ensureOk(healthResponse, 'frontend login route health check');

  const prisma = new PrismaClient({
    datasources: {
      db: { url: databaseUrl },
    },
  });

  try {
    await prisma.$connect();
    const bootstrap = await bootstrapDealer(prisma, email, password);

    const browserSession = await openBrowser(options, env);
    const browser = browserSession.browser;
    const browserFrontendUrl = resolveBrowserFrontendUrl(
      frontendUrl,
      browserSession.browserlessEndpoint,
      env,
    );

    try {
      const context = await browser.createBrowserContext();
      const page = await context.newPage();
      page.setDefaultTimeout(60000);

      await login(page, browserFrontendUrl, email, password);

      const loginCookies = await page.cookies(browserFrontendUrl);
      const accessCookie = loginCookies.find((cookie) => cookie.name === ACCESS_COOKIE_NAME);
      const refreshCookie = loginCookies.find((cookie) => cookie.name === REFRESH_COOKIE_NAME);

      assert(accessCookie, 'expected an access-token cookie after UI login');
      assert(refreshCookie, 'expected a refresh-token cookie after UI login');

      await overwriteAccessCookie(page, browserFrontendUrl, accessCookie);
      await assertActivitySurvivesRefresh(page, browserFrontendUrl);

      const refreshedCookies = await page.cookies(browserFrontendUrl);
      const refreshedAccessCookie = refreshedCookies.find(
        (cookie) => cookie.name === ACCESS_COOKIE_NAME,
      );
      assert(
        refreshedAccessCookie,
        'expected the access-token cookie to be restored after refresh',
      );
      assert.notEqual(
        refreshedAccessCookie.value,
        'expired-access-token',
        'expected refresh to replace the invalid access token',
      );

      const proxy = await assertProxyPath(page, browserFrontendUrl, proxyTargetUrl);

      console.log(
        JSON.stringify(
          {
            frontendUrl,
            browserFrontendUrl,
            databaseUrl: databaseUrl.replace(/:[^:@/]+@/, ':***@'),
            userId: bootstrap.user.id,
            dealerId: bootstrap.dealer.id,
            sessionRefreshVerified: true,
            proxy,
          },
          null,
          2,
        ),
      );

      await context.close();
    } finally {
      await browser.close();
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.stack || error.message || String(error));
  process.exit(1);
});
