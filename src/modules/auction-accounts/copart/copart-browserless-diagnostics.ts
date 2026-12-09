import { redactToken } from './copart-browserless';

export type BrowserlessTokenSource = 'BROWSERLESS_TOKEN' | 'TOKEN' | 'default-fallback' | 'missing';

export type BrowserlessDiagnosticsResult = {
  browserlessUrl: string | null;
  browserlessOrigin: string | null;
  tokenSource: BrowserlessTokenSource;
  tokenConfigured: boolean;
  tokenPreview: string | null;
  probe: {
    checkedAt: string;
    status: 'ok' | 'auth_failed' | 'unavailable' | 'error' | 'skipped';
    httpStatus: number | null;
    message: string;
    endpoint: string | null;
  };
};

export type BrowserlessDiagnosticsContext = {
  browserlessUrl: string | null;
  getBrowserlessToken: () => string;
};

export async function getBrowserlessDiagnostics(
  context: BrowserlessDiagnosticsContext,
): Promise<BrowserlessDiagnosticsResult> {
  const browserlessUrl = context.browserlessUrl;

  if (!browserlessUrl) {
    return {
      browserlessUrl: null,
      browserlessOrigin: null,
      tokenSource: 'missing',
      tokenConfigured: false,
      tokenPreview: null,
      probe: {
        checkedAt: new Date().toISOString(),
        status: 'skipped',
        httpStatus: null,
        message: 'BROWSERLESS_URL is not configured for this runtime',
        endpoint: null,
      },
    };
  }

  const rawBrowserlessToken = process.env.BROWSERLESS_TOKEN;
  const rawTokenAlias = process.env.TOKEN;

  const tokenSource: BrowserlessTokenSource = rawBrowserlessToken
    ? 'BROWSERLESS_TOKEN'
    : rawTokenAlias
      ? 'TOKEN'
      : 'default-fallback';

  let token = '';
  try {
    token = context.getBrowserlessToken();
  } catch {
    token = '';
  }

  const tokenPreview = redactToken(token);

  let browserlessOrigin: string | null = null;
  let metadataEndpoint: string | null = null;

  try {
    const parsed = new URL(browserlessUrl);
    const probeUrl = new URL(`${parsed.protocol}//${parsed.host}`);
    probeUrl.protocol = probeUrl.protocol === 'wss:' ? 'https:' : 'http:';
    probeUrl.pathname = '/json/version';
    probeUrl.search = '';

    if (token) {
      probeUrl.searchParams.set('token', token);
    }

    browserlessOrigin = `${probeUrl.protocol}//${probeUrl.host}`;
    metadataEndpoint = `${probeUrl.protocol}//${probeUrl.host}/json/version`;

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), 10000);
    const response = await fetch(probeUrl.toString(), {
      method: 'GET',
      signal: controller.signal,
    }).finally(() => clearTimeout(timeoutHandle));

    if (response.ok) {
      return {
        browserlessUrl,
        browserlessOrigin,
        tokenSource,
        tokenConfigured: Boolean(token),
        tokenPreview,
        probe: {
          checkedAt: new Date().toISOString(),
          status: 'ok',
          httpStatus: response.status,
          message: 'Browserless auth probe succeeded',
          endpoint: metadataEndpoint,
        },
      };
    }

    if (response.status === 401) {
      return {
        browserlessUrl,
        browserlessOrigin,
        tokenSource,
        tokenConfigured: Boolean(token),
        tokenPreview,
        probe: {
          checkedAt: new Date().toISOString(),
          status: 'auth_failed',
          httpStatus: response.status,
          message: 'Browserless rejected the token (401 Unauthorized)',
          endpoint: metadataEndpoint,
        },
      };
    }

    return {
      browserlessUrl,
      browserlessOrigin,
      tokenSource,
      tokenConfigured: Boolean(token),
      tokenPreview,
      probe: {
        checkedAt: new Date().toISOString(),
        status: 'unavailable',
        httpStatus: response.status,
        message: `Browserless probe returned HTTP ${response.status}`,
        endpoint: metadataEndpoint,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return {
      browserlessUrl,
      browserlessOrigin,
      tokenSource,
      tokenConfigured: Boolean(token),
      tokenPreview,
      probe: {
        checkedAt: new Date().toISOString(),
        status: 'error',
        httpStatus: null,
        message: `Browserless probe failed: ${message}`,
        endpoint: metadataEndpoint,
      },
    };
  }
}
