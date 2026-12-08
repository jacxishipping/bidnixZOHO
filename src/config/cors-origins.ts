export type CorsOriginSetting = string[] | true | false;

/**
 * Single source of truth for credentialed CORS origins (HTTP + Socket.IO).
 *
 * A wildcard is only acceptable outside production: with `credentials: true`
 * reflecting an arbitrary origin lets any website send authenticated
 * requests. In production the value must be an explicit allowlist, which
 * `validateEnvironment` enforces at startup.
 */
export const resolveCorsOrigins = (
  nodeEnv: string = process.env.NODE_ENV ?? 'development',
): CorsOriginSetting => {
  const raw = process.env.CORS_ORIGINS?.trim();

  if (!raw || raw === '*') {
    return nodeEnv === 'production' ? false : true;
  }

  const origins = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (origins.length === 0 || origins.includes('*')) {
    return nodeEnv === 'production' ? false : true;
  }

  return origins;
};
