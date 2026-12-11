import { Injectable } from '@nestjs/common';
import type { SignOptions } from 'jsonwebtoken';

import { resolveCorsOrigins, type CorsOriginSetting } from './cors-origins';
import { getOptionalEnv, getPort, getRequiredEnv, initializeEnvironment } from './env';

const DEFAULT_USERNAME_SELECTORS = [
  'input#email-member-number',
  'input#userIDOrEmail',
  'input#username',
  'input[formcontrolname="userId"]',
  'input[name="emailAddress"]',
  'input[name="username"]',
  'input[type="email"]',
  'input[autocomplete="username"]',
];
const DEFAULT_PASSWORD_SELECTORS = [
  'input#member-password',
  'input#password',
  'input[formcontrolname="password"]',
  'input[name="password"]',
  'input[type="password"]',
  'input[autocomplete="current-password"]',
];
const DEFAULT_LOGIN_BUTTON_SELECTORS = [
  'button[data-uname="loginSigninmemberbutton"]',
  'button.sign-in-button',
  'button.cprt-btn-blue.sign-in-button',
  'button[type="submit"]',
  'input[type="submit"]',
];
const DEFAULT_COOKIE_BUTTON_SELECTORS = [
  'button#onetrust-accept-btn-handler',
  'button[aria-label="Accept"]',
  'button[mode="primary"]',
];

const parsePositiveIntegerEnv = (value: string | undefined, fallback: number): number => {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const parseBooleanEnv = (value: string | undefined, fallback = false): boolean => {
  if (!value) {
    return fallback;
  }

  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
};

const parseSelectorList = (value: string | undefined, fallback: string[]): string[] => {
  if (!value) {
    return fallback;
  }

  const parsedSelectors = value
    .split('||')
    .map((item) => item.trim())
    .filter(Boolean);

  if (parsedSelectors.length === 0) {
    return fallback;
  }

  return Array.from(new Set([...parsedSelectors, ...fallback]));
};

const normalizeTokenValue = (rawValue: string): string => {
  let token = rawValue.trim();

  const hasWrappedDoubleQuotes = token.startsWith('"') && token.endsWith('"');
  const hasWrappedSingleQuotes = token.startsWith("'") && token.endsWith("'");

  if (hasWrappedDoubleQuotes || hasWrappedSingleQuotes) {
    token = token.slice(1, -1).trim();
  }

  token = token.replace(/^\??token=/i, '').trim();

  try {
    token = decodeURIComponent(token);
  } catch {
    // Keep original token if it is not URL encoded.
  }

  return token;
};

const ensureMinLength = (label: string, value: string, minLength: number): string => {
  if (value.length < minLength) {
    throw new Error(`${label} must be at least ${minLength} characters long`);
  }

  return value;
};

@Injectable()
export class AppConfigService {
  constructor() {
    initializeEnvironment();
  }

  get jwtSecret(): string {
    return ensureMinLength('JWT_SECRET', getRequiredEnv('JWT_SECRET'), 32);
  }

  get nodeEnv(): string {
    return getOptionalEnv('NODE_ENV', 'development') ?? 'development';
  }

  get appRelease(): string {
    return (
      getOptionalEnv('APP_RELEASE', getOptionalEnv('APP_GIT_SHA', 'unknown') ?? 'unknown') ??
      'unknown'
    );
  }

  get appGitSha(): string | undefined {
    return getOptionalEnv('APP_GIT_SHA')?.trim() || undefined;
  }

  get appBuildTimestamp(): string | undefined {
    return getOptionalEnv('APP_BUILD_TIMESTAMP')?.trim() || undefined;
  }

  get sentryDsn(): string | undefined {
    return getOptionalEnv('SENTRY_DSN')?.trim() || undefined;
  }

  get aiNvidiaApiKey(): string | undefined {
    return getOptionalEnv('AI_NVIDIA_API_KEY')?.trim() || undefined;
  }

  get aiNvidiaBaseUrl(): string {
    return (
      getOptionalEnv('AI_NVIDIA_BASE_URL', 'https://integrate.api.nvidia.com/v1') ??
      'https://integrate.api.nvidia.com/v1'
    ).replace(/\/+$/, '');
  }

  get aiNvidiaModel(): string {
    return (
      getOptionalEnv('AI_NVIDIA_MODEL', 'nvidia/nemotron-3-ultra-550b-a55b') ??
      'nvidia/nemotron-3-ultra-550b-a55b'
    );
  }

  get sentryEnvironment(): string {
    return getOptionalEnv('SENTRY_ENVIRONMENT', this.nodeEnv) ?? this.nodeEnv;
  }

  get sentryTracesSampleRate(): number {
    const raw = getOptionalEnv('SENTRY_TRACES_SAMPLE_RATE');
    if (!raw) return this.nodeEnv === 'production' ? 0.1 : 1.0;
    const parsed = Number.parseFloat(raw);
    if (Number.isNaN(parsed) || parsed < 0 || parsed > 1) {
      return 0.1;
    }
    return parsed;
  }

  get logLevel(): string {
    return getOptionalEnv('LOG_LEVEL', this.nodeEnv === 'production' ? 'info' : 'debug') ?? 'info';
  }

  get jwtExpiresIn(): NonNullable<SignOptions['expiresIn']> {
    return (getOptionalEnv('JWT_EXPIRES_IN', '1d') ?? '1d') as NonNullable<
      SignOptions['expiresIn']
    >;
  }

  get appBaseUrl(): string {
    return (
      getOptionalEnv(
        'APP_BASE_URL',
        getOptionalEnv('NEXT_PUBLIC_WEB_URL', 'http://localhost:3000') ?? 'http://localhost:3000',
      ) ?? 'http://localhost:3000'
    );
  }

  get authCookieSecure(): boolean {
    return parseBooleanEnv(getOptionalEnv('AUTH_COOKIE_SECURE'), this.nodeEnv === 'production');
  }

  get auctionCredentialsEncryptionKey(): string {
    return ensureMinLength(
      'AUCTION_CREDENTIALS_ENCRYPTION_KEY',
      getRequiredEnv('AUCTION_CREDENTIALS_ENCRYPTION_KEY'),
      32,
    );
  }

  get copartLoginUrl(): string {
    return getRequiredEnv('TARGET_LOGIN_URL');
  }

  get copartDashboardUrl(): string {
    return getRequiredEnv('DASHBOARD_URL');
  }

  get scraperHeadless(): boolean {
    return parseBooleanEnv(getOptionalEnv('SCRAPER_HEADLESS'), false);
  }

  get scraperExecutablePath(): string | undefined {
    return getOptionalEnv('SCRAPER_EXECUTABLE_PATH')?.trim() || undefined;
  }

  get scraperUserAgent(): string | undefined {
    return getOptionalEnv('SCRAPER_USER_AGENT')?.trim() || undefined;
  }

  get scraperExtractionSelector(): string {
    return (
      getOptionalEnv('SCRAPER_EXTRACTION_SELECTOR', '.amount-due-class-placeholder') ??
      '.amount-due-class-placeholder'
    );
  }

  get scraperExtractionSelectors(): string[] {
    return parseSelectorList(getOptionalEnv('SCRAPER_EXTRACTION_SELECTOR'), [
      '.amount-due-class-placeholder',
    ]);
  }

  get scraperUsernameSelectors(): string[] {
    return parseSelectorList(
      getOptionalEnv('SCRAPER_USERNAME_SELECTOR'),
      DEFAULT_USERNAME_SELECTORS,
    );
  }

  get scraperPasswordSelectors(): string[] {
    return parseSelectorList(
      getOptionalEnv('SCRAPER_PASSWORD_SELECTOR'),
      DEFAULT_PASSWORD_SELECTORS,
    );
  }

  get scraperLoginButtonSelectors(): string[] {
    return parseSelectorList(
      getOptionalEnv('SCRAPER_LOGIN_BUTTON_SELECTOR'),
      DEFAULT_LOGIN_BUTTON_SELECTORS,
    );
  }

  get scraperCookieButtonSelectors(): string[] {
    return parseSelectorList(
      getOptionalEnv('SCRAPER_COOKIE_BUTTON_SELECTOR'),
      DEFAULT_COOKIE_BUTTON_SELECTORS,
    );
  }

  get corsOrigins(): CorsOriginSetting {
    return resolveCorsOrigins(this.nodeEnv);
  }

  /**
   * Express `trust proxy` setting. Controls whether `req.ip` honors
   * X-Forwarded-For. Accepts true/false, a hop count, or an IP/CIDR list.
   */
  get trustProxy(): boolean | number | string {
    const raw = getOptionalEnv('TRUST_PROXY')?.trim();

    if (!raw) {
      return false;
    }

    const normalized = raw.toLowerCase();
    if (normalized === 'true') {
      return true;
    }
    if (normalized === 'false') {
      return false;
    }

    const hops = Number(raw);
    if (Number.isInteger(hops) && hops >= 0) {
      return hops;
    }

    return raw;
  }

  get databaseUrl(): string {
    return getRequiredEnv('DATABASE_URL');
  }

  /** Max connections in Prisma pool. Set via DATABASE_POOL_SIZE env var. Default: 10 */
  get databasePoolSize(): number {
    const raw = getOptionalEnv('DATABASE_POOL_SIZE');
    if (!raw) return 10;
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 10;
  }

  get port(): number {
    return getPort();
  }

  get smtpHost(): string | undefined {
    return getOptionalEnv('SMTP_HOST')?.trim() || undefined;
  }

  get smtpPort(): number {
    const raw = getOptionalEnv('SMTP_PORT', '587');
    return parseInt(raw ?? '587', 10);
  }

  get smtpSecure(): boolean {
    return parseBooleanEnv(getOptionalEnv('SMTP_SECURE'), false);
  }

  get smtpUser(): string {
    return getOptionalEnv('SMTP_USER', '') ?? '';
  }

  get smtpPass(): string {
    return getOptionalEnv('SMTP_PASS', '') ?? '';
  }

  get smtpFrom(): string {
    return getOptionalEnv('SMTP_FROM', 'noreply@jxbidding.com') ?? 'noreply@jxbidding.com';
  }

  // ── Redis ──────────────────────────────────────────────────────────
  get redisUrl(): string {
    return getOptionalEnv('REDIS_URL', 'redis://localhost:6379') ?? 'redis://localhost:6379';
  }

  // ── Browserless ────────────────────────────────────────────────────
  get browserlessUrl(): string | undefined {
    const defaultUrl = this.nodeEnv === 'production' ? undefined : 'ws://localhost:3100';
    return getOptionalEnv('BROWSERLESS_URL', defaultUrl)?.trim() || undefined;
  }

  get browserlessToken(): string {
    const rawToken = getOptionalEnv('BROWSERLESS_TOKEN') ?? getOptionalEnv('TOKEN');

    if (rawToken) {
      const normalized = normalizeTokenValue(rawToken);

      if (normalized) {
        return normalized;
      }
    }

    const browserlessUrl = this.browserlessUrl;

    if (browserlessUrl) {
      let hostname = '';

      try {
        hostname = new URL(browserlessUrl).hostname.toLowerCase();
      } catch {
        hostname = '';
      }

      const isLocalBrowserless =
        hostname === 'localhost' || hostname === '127.0.0.1' || hostname === 'browserless';

      if (!isLocalBrowserless || this.nodeEnv === 'production') {
        throw new Error(
          'Browserless token is missing. Set BROWSERLESS_TOKEN (or TOKEN) to match Browserless service TOKEN.',
        );
      }
    }

    return 'jxbidding-scraper';
  }

  get browserlessTimeoutMs(): number {
    return parsePositiveIntegerEnv(getOptionalEnv('BROWSERLESS_TIMEOUT_MS'), 180 * 1000);
  }

  /**
   * Whether to append Browserless-specific query parameters (token, timeout,
   * blockAds) to BROWSERLESS_URL. CDP providers that reject unknown query
   * parameters should set BROWSERLESS_APPEND_QUERY_PARAMS=false.
   */
  get browserlessAppendQueryParams(): boolean {
    return parseBooleanEnv(getOptionalEnv('BROWSERLESS_APPEND_QUERY_PARAMS'), true);
  }

  get browserlessDealerConcurrency(): number {
    return parsePositiveIntegerEnv(getOptionalEnv('BROWSERLESS_DEALER_CONCURRENT'), 2);
  }

  get browserlessCircuitBreakSeconds(): number {
    return parsePositiveIntegerEnv(getOptionalEnv('BROWSERLESS_CIRCUIT_BREAK_SECONDS'), 60);
  }

  get browserlessStealthEnabled(): boolean {
    return parseBooleanEnv(getOptionalEnv('BROWSERLESS_STEALTH'), false);
  }

  get browserlessBlockAdsEnabled(): boolean {
    return parseBooleanEnv(getOptionalEnv('BROWSERLESS_BLOCK_ADS'), false);
  }

  // ── Proxy ──────────────────────────────────────────────────────────
  get proxyServer(): string | undefined {
    return getOptionalEnv('PROXY_SERVER')?.trim() || undefined;
  }

  get proxyUsername(): string | undefined {
    return getOptionalEnv('PROXY_USERNAME')?.trim() || undefined;
  }

  get proxyPassword(): string | undefined {
    return getOptionalEnv('PROXY_PASSWORD')?.trim() || undefined;
  }

  get useProxy(): boolean {
    return parseBooleanEnv(getOptionalEnv('SCRAPER_USE_PROXY'), false);
  }

  // ── Oxylabs ──────────────────────────────────────────────────────────
  get oxylabsUsername(): string | undefined {
    return getOptionalEnv('OXYLABS_USERNAME')?.trim() || undefined;
  }

  get oxylabsPassword(): string | undefined {
    return getOptionalEnv('OXYLABS_PASSWORD')?.trim() || undefined;
  }

  // ── Cron ───────────────────────────────────────────────────────────
  get auctionSyncCron(): string {
    return getOptionalEnv('AUCTION_SYNC_CRON', '*/5 * * * *') ?? '*/5 * * * *';
  }

  get auctionSyncEnabled(): boolean {
    return parseBooleanEnv(getOptionalEnv('AUCTION_SYNC_ENABLED'), true);
  }
}
