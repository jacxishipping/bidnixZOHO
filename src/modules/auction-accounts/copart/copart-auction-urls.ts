import { buildCopartG2AuctionUrl, isCopartG2AuctionUrl } from './copart-g2-urls';

export function resolveCopartAuctionDashboardFallbackUrl(
  targetUrl: string,
  yardNumber?: string | null,
  lane?: string | null,
): string | null {
  if (!isCopartG2AuctionUrl(targetUrl)) {
    return null;
  }

  try {
    const parsedTargetUrl = new URL(targetUrl);
    let resolvedYard =
      yardNumber?.trim() || parsedTargetUrl.searchParams.get('auctionId')?.trim() || '';
    let resolvedLane = lane?.trim() || parsedTargetUrl.searchParams.get('lane')?.trim() || '';

    if ((!resolvedYard || !resolvedLane) && parsedTargetUrl.searchParams.has('auctionDetails')) {
      const auctionDetails = parsedTargetUrl.searchParams.get('auctionDetails')?.trim() || '';
      const separatorIndex = auctionDetails.indexOf('-');

      if (separatorIndex > 0) {
        if (!resolvedYard) {
          resolvedYard = auctionDetails.slice(0, separatorIndex).trim();
        }

        if (!resolvedLane) {
          resolvedLane = auctionDetails.slice(separatorIndex + 1).trim();
        }
      }
    }

    if (!resolvedYard || !resolvedLane) {
      const loginTokenMatch = parsedTargetUrl.pathname.match(
        /\/g2\/api\/v1\/buyer\/login\/([^/?#]+)/i,
      );

      if (loginTokenMatch) {
        const token = decodeURIComponent(loginTokenMatch[1] ?? '').trim();
        const parsedToken = token.match(/^COPART(\d+)([A-Za-z][A-Za-z0-9-]*)$/i);

        if (parsedToken) {
          if (!resolvedYard) {
            resolvedYard = parsedToken[1];
          }

          if (!resolvedLane) {
            resolvedLane = parsedToken[2];
          }
        }
      }
    }

    if (!resolvedYard || !resolvedLane) {
      return null;
    }

    return buildCopartG2AuctionUrl(resolvedYard, resolvedLane);
  } catch {
    return null;
  }
}
