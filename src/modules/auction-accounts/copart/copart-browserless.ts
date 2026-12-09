export const BROWSERLESS_PREWARM_TTL_MS = 10 * 60 * 1000;

export function normalizeBrowserlessTokenCandidate(rawValue: string | undefined): string | null {
  if (!rawValue) {
    return null;
  }

  let token = rawValue.trim();

  if (!token) {
    return null;
  }

  const hasWrappedDoubleQuotes = token.startsWith('"') && token.endsWith('"');
  const hasWrappedSingleQuotes = token.startsWith("'") && token.endsWith("'");

  if (hasWrappedDoubleQuotes || hasWrappedSingleQuotes) {
    token = token.slice(1, -1).trim();
  }

  token = token.replace(/^\??token=/i, '').trim();

  try {
    token = decodeURIComponent(token);
  } catch {
    // Keep original token when it is not URL encoded.
  }

  return token || null;
}

export function describeBrowserlessError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  if (typeof error === 'object' && error !== null) {
    const candidate = error as { message?: unknown; error?: unknown };

    if (typeof candidate.message === 'string' && candidate.message.trim()) {
      return candidate.message;
    }

    if (candidate.error instanceof Error && candidate.error.message.trim()) {
      return candidate.error.message;
    }
  }

  return 'Unknown Browserless connection error';
}

export function redactToken(token: string): string | null {
  if (!token) {
    return null;
  }

  if (token.length <= 8) {
    return `${token.slice(0, 2)}...${token.slice(-2)}`;
  }

  return `${token.slice(0, 4)}...${token.slice(-4)}`;
}

export function resolveBrowserlessViewerPrewarmExpiry(cookieExpiresAt: string | null) {
  const fallback = Date.now() + BROWSERLESS_PREWARM_TTL_MS;

  if (!cookieExpiresAt) {
    return fallback;
  }

  const parsed = new Date(cookieExpiresAt).getTime();

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.max(Date.now() + 30_000, Math.min(parsed, fallback));
}
