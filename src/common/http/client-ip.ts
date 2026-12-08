/**
 * Resolves the client IP for rate limiting and audit records.
 *
 * `X-Forwarded-For` is intentionally not read here. Express only derives
 * `request.ip` from it when `trust proxy` matches the real deployment
 * topology, so reading the header directly would let any client spoof its
 * address and bypass per-IP throttling.
 */
type ClientIpRequest = {
  ip?: string;
  socket?: { remoteAddress?: string };
};

export const resolveClientIp = (request: ClientIpRequest): string => {
  const ip = request.ip?.trim() || request.socket?.remoteAddress?.trim();

  return ip || 'unknown';
};
