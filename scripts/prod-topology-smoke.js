#!/usr/bin/env node

const DEFAULT_TIMEOUT_MS = 15000;

const getRequiredEnv = (name) => {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.replace(/\/$/, '');
};

const withTimeout = async (promise, label, timeoutMs = DEFAULT_TIMEOUT_MS) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await promise(controller.signal);
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error(`${label} timed out after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

const assertFetchOk = async (url, label, init = {}) => {
  const response = await withTimeout((signal) => fetch(url, { ...init, signal }), label);

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`${label} failed with ${response.status}: ${body.slice(0, 300)}`);
  }

  console.log(`✓ ${label} (${response.status})`);
  return response;
};

const main = async () => {
  const webOrigin = getRequiredEnv('WEB_ORIGIN');
  const apiOrigin = getRequiredEnv('API_ORIGIN');
  const viewerOrigin = process.env.VIEWER_ORIGIN?.trim().replace(/\/$/, '') || apiOrigin;

  await assertFetchOk(`${webOrigin}/login`, 'Vercel web login page');
  await assertFetchOk(`${apiOrigin}/api/health/ready`, 'Render backend readiness');
  await assertFetchOk(`${viewerOrigin}/api/health/ready`, 'Render viewer readiness');

  const backendHealth = await assertFetchOk(`${apiOrigin}/api/health`, 'Render backend health');
  const healthPayload = await backendHealth.json().catch(() => null);
  const browserless = healthPayload?.dependencies?.browserless;

  if (!browserless) {
    throw new Error('Backend health response did not include dependencies.browserless');
  }

  if (browserless.status !== 'ok') {
    throw new Error(`Browserless dependency is not healthy: ${JSON.stringify(browserless)}`);
  }

  console.log(`✓ Browserless dependency healthy (${browserless.latencyMs ?? 'unknown'}ms)`);
  console.log('Production topology smoke checks passed.');
};

main().catch((error) => {
  console.error(`Production topology smoke checks failed: ${error.message || error}`);
  process.exit(1);
});
