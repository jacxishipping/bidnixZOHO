const assert = require('node:assert/strict');
const puppeteer = require('puppeteer');

const baseUrl = (process.env.JXBIDDING_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const headless = process.env.JXBIDDING_HEADLESS !== 'false';

const roleConfigs = {
  admin: {
    mode: 'email',
    defaultPath: '/',
    credentials: {
      email: process.env.JXBIDDING_ADMIN_EMAIL,
      password: process.env.JXBIDDING_ADMIN_PASSWORD,
    },
    present: ['Overview', 'Dealers', 'Analytics', 'Operations', 'Invoices', 'Payments', 'Settings'],
    absent: ['Auction Accounts', 'Live Lanes', 'My Purchases', 'My Vehicles', 'Broker Dashboard'],
    routeChecks: [
      { label: 'Invoices', path: '/invoices', heading: 'Invoices' },
      { label: 'Payments', path: '/payments', heading: 'Payments' },
      { label: 'Operations', path: '/operations', heading: 'Operations' },
    ],
  },
  dealer: {
    mode: 'email',
    defaultPath: '/',
    credentials: {
      email: process.env.JXBIDDING_DEALER_EMAIL,
      password: process.env.JXBIDDING_DEALER_PASSWORD,
    },
    present: [
      'Overview',
      'Auction Accounts',
      'Customers',
      'Purchases',
      'Invoices',
      'Payments',
      'Settings',
    ],
    absent: ['Dealers', 'Analytics', 'Operations', 'Broker Dashboard', 'My Purchases'],
    routeChecks: [
      { label: 'Auction Accounts', path: '/auction-accounts', heading: 'Auction Accounts' },
      { label: 'Invoices', path: '/invoices', heading: 'Invoices' },
      { label: 'Payments', path: '/payments', heading: 'Payments' },
    ],
  },
  broker: {
    mode: 'code',
    defaultPath: '/broker-dashboard',
    credentials: {
      code: process.env.JXBIDDING_BROKER_CODE,
    },
    present: [
      'Broker Dashboard',
      'Auction Accounts',
      'Customers',
      'Invoices',
      'Payments',
      'Activity',
    ],
    absent: ['Settings', 'Purchases', 'Dealers', 'Analytics', 'Operations', 'My Purchases'],
    routeChecks: [
      { label: 'Invoices', path: '/invoices', heading: 'Invoices' },
      { label: 'Payments', path: '/payments', heading: 'Payments' },
      { label: 'Auction Accounts', path: '/auction-accounts', heading: 'Auction Accounts' },
    ],
  },
  customer: {
    mode: process.env.JXBIDDING_CUSTOMER_CODE ? 'code' : 'email',
    defaultPath: '/customer-desk',
    credentials: {
      email: process.env.JXBIDDING_CUSTOMER_EMAIL,
      password: process.env.JXBIDDING_CUSTOMER_PASSWORD,
      code: process.env.JXBIDDING_CUSTOMER_CODE,
    },
    present: ['My Desk', 'My Bids', 'My Purchases', 'My Vehicles', 'Profile'],
    absent: ['Invoices', 'Payments', 'Settings', 'Auction Accounts', 'Dealers', 'Operations'],
    routeChecks: [
      { label: 'My Purchases', path: '/my-purchases', heading: 'My Purchases' },
      { label: 'My Vehicles', path: '/my-vehicles', heading: 'My Vehicles' },
      { label: 'My Bids', path: '/my-bids', heading: 'My Bids' },
    ],
  },
};

function ensureCredentials() {
  for (const [role, config] of Object.entries(roleConfigs)) {
    if (config.mode === 'email') {
      assert(
        config.credentials.email,
        `Missing email credential for ${role}. Set the matching JXBIDDING_* env vars.`,
      );
      assert(
        config.credentials.password,
        `Missing password credential for ${role}. Set the matching JXBIDDING_* env vars.`,
      );
      continue;
    }

    assert(
      config.credentials.code,
      `Missing access code credential for ${role}. Set the matching JXBIDDING_* env vars.`,
    );
  }
}

async function clickText(page, text) {
  await page.locator(`::-p-text(${JSON.stringify(text)})`).click();
}

async function loginForRole(page, role, config) {
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle2' });

  if (config.mode === 'code') {
    await clickText(page, 'Broker Code');
    await page.waitForSelector('#brokerCode');
    await page.type('#brokerCode', config.credentials.code);
  } else {
    await page.waitForSelector('#email');
    await page.type('#email', config.credentials.email);
    await page.type('#password', config.credentials.password);
  }

  await page.click('button[type="submit"]');
  await page.waitForFunction(() => window.location.pathname !== '/login', { timeout: 60000 });
  await page.waitForFunction(
    (expectedPath) => window.location.pathname === expectedPath,
    { timeout: 60000 },
    config.defaultPath,
  );

  assert.equal(
    await page.evaluate(() => window.location.pathname),
    config.defaultPath,
    `${role} did not land on the expected default route`,
  );
  await page.waitForSelector('nav[aria-label="Primary navigation"]');
}

async function getNavLabels(page) {
  return page.$$eval('nav[aria-label="Primary navigation"] a', (links) =>
    links.map((link) => link.textContent.trim()).filter(Boolean),
  );
}

async function clickNavLabel(page, label) {
  await page.$$eval(
    'nav[aria-label="Primary navigation"] a',
    (links, wanted) => {
      const match = links.find((link) => link.textContent.trim() === wanted);
      if (!match) {
        throw new Error(`Navigation label not found: ${wanted}`);
      }
      match.click();
    },
    label,
  );
}

async function assertHeading(page, heading) {
  await page.waitForFunction(
    (expectedHeading) => {
      const headingNode = document.querySelector('h1');
      return headingNode && headingNode.textContent.trim() === expectedHeading;
    },
    {},
    heading,
  );
}

async function runRoleCheck(browser, role, config) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(30000);

  try {
    await loginForRole(page, role, config);
    const navLabels = await getNavLabels(page);

    for (const label of config.present) {
      assert(navLabels.includes(label), `${role} nav is missing ${label}`);
    }

    for (const label of config.absent) {
      assert(!navLabels.includes(label), `${role} nav should not include ${label}`);
    }

    for (const routeCheck of config.routeChecks) {
      await clickNavLabel(page, routeCheck.label);
      await page.waitForFunction(
        (expectedPath) => window.location.pathname === expectedPath,
        {},
        routeCheck.path,
      );
      await assertHeading(page, routeCheck.heading);
    }

    console.log(`ROLE_NAV_OK ${role}`);
  } finally {
    await context.close();
  }
}

async function main() {
  ensureCredentials();
  const browser = await puppeteer.launch({
    headless,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    for (const [role, config] of Object.entries(roleConfigs)) {
      await runRoleCheck(browser, role, config);
    }

    console.log('ROLE_NAVIGATION_CHECKS_PASSED');
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error('ROLE_NAVIGATION_CHECKS_FAILED');
  console.error(error);
  process.exitCode = 1;
});
