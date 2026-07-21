#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const options = {
    envFile: '.env',
    liveCopart: false,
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

    if (arg === '--live-copart') {
      options.liveCopart = true;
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

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();

  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!response.ok) {
    throw new Error(
      `${options.method || 'GET'} ${url} failed: ${response.status} ${JSON.stringify(body)}`,
    );
  }

  return body;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const env = parseEnvFile(options.envFile);
  const apiBaseUrl = (
    process.env.API_BASE_URL ||
    env.NEXT_PUBLIC_API_URL ||
    'http://localhost:4000/api'
  ).replace(/\/$/, '');
  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const proxyEnabled = String(env.SCRAPER_USE_PROXY || '').toLowerCase() === 'true';
  const timestamp = Date.now();
  const password = 'DockerSmoke123!';

  const summary = {
    apiBaseUrl,
    frontendUrl,
    liveCopart: options.liveCopart,
  };

  const health = await requestJson(`${apiBaseUrl}/health`);
  if (health.status !== 'ok') {
    throw new Error(`Backend health is not ok: ${JSON.stringify(health)}`);
  }
  if (health.dependencies?.browserless?.status !== 'ok') {
    throw new Error(
      `Browserless dependency is not healthy: ${JSON.stringify(health.dependencies?.browserless)}`,
    );
  }
  summary.health = health;

  const frontendResponse = await fetch(frontendUrl, { method: 'HEAD' });
  if (!frontendResponse.ok) {
    throw new Error(`Frontend check failed: ${frontendResponse.status}`);
  }
  summary.frontendStatus = frontendResponse.status;

  const adminEmail = `docker-smoke-admin-${timestamp}@example.com`;
  const adminAuth = await requestJson(`${apiBaseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Docker Smoke Admin',
      email: adminEmail,
      password,
      role: 'admin',
    }),
  });
  summary.adminUser = adminAuth.user;

  const dealerOwnerEmail = `docker-smoke-dealer-${timestamp}@example.com`;
  const dealer = await requestJson(`${apiBaseUrl}/dealers`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${adminAuth.accessToken}`,
    },
    body: JSON.stringify({
      name: `Docker Smoke Dealer ${timestamp}`,
      ownerName: 'Docker Smoke Dealer Owner',
      ownerEmail: dealerOwnerEmail,
      ownerPassword: password,
    }),
  });
  summary.dealer = { id: dealer.id, ownerEmail: dealer.owner?.email || dealerOwnerEmail };

  const dealerAuth = await requestJson(`${apiBaseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: dealerOwnerEmail,
      password,
    }),
  });

  const me = await requestJson(`${apiBaseUrl}/auth/me`, {
    headers: {
      authorization: `Bearer ${dealerAuth.accessToken}`,
    },
  });

  if (me.role !== 'dealer') {
    throw new Error(`Expected dealer role after dealer-owner login, got ${me.role}`);
  }
  summary.dealerAuth = { userId: me.id, role: me.role };

  if (options.liveCopart) {
    if (!env.ACCOUNT_EMAIL || !env.ACCOUNT_PASSWORD) {
      throw new Error(
        'Live Copart smoke requires ACCOUNT_EMAIL and ACCOUNT_PASSWORD in the env file',
      );
    }

    let auctionAccount;
    try {
      auctionAccount = await requestJson(`${apiBaseUrl}/auction-accounts`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${dealerAuth.accessToken}`,
        },
        body: JSON.stringify({
          dealerId: dealer.id,
          platform: 'copart',
          email: env.ACCOUNT_EMAIL,
          password: env.ACCOUNT_PASSWORD,
          status: 'active',
        }),
      });
    } catch (error) {
      const failureHint = proxyEnabled
        ? 'This can mean Copart rejected the stored credentials or required an OTP/Captcha challenge, but in Docker it can also mean the upstream proxy tunnel or proxy auth was rejected before Copart loaded.'
        : 'This usually means Copart rejected the stored credentials, required an OTP/Captcha challenge, or presented a login surface the automation could not complete.';

      throw new Error(
        `Live Copart verification failed after reaching the Docker backend. ${failureHint} Original error: ${error.message}`,
      );
    }

    summary.copartAccount = {
      id: auctionAccount.id,
      platform: auctionAccount.platform,
      dealerId: auctionAccount.dealerId,
    };

    const copartRun = await requestJson(
      `${apiBaseUrl}/auction-accounts/${auctionAccount.id}/copart-session`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${dealerAuth.accessToken}`,
        },
      },
    );

    if (!copartRun.authenticated || copartRun.lastRunStatus !== 'success') {
      throw new Error(`Copart session run did not succeed: ${JSON.stringify(copartRun)}`);
    }

    summary.copartRun = {
      authenticated: copartRun.authenticated,
      lastRunStatus: copartRun.lastRunStatus,
      loginMode: copartRun.loginMode ?? copartRun.details?.loginMode ?? null,
    };
  }

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
