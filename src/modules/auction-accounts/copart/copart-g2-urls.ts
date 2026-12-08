export const buildCopartG2AuctionUrl = (yardNumber: string, lane: string): string => {
  const g2Url = new URL('https://g2auction.copart.com/g2/auctions.html');
  g2Url.searchParams.set('siteLanguage', 'en');
  g2Url.searchParams.set('appId', 'g2');
  g2Url.searchParams.set('auctionId', yardNumber.trim());
  g2Url.searchParams.set('lane', lane.trim());
  return g2Url.toString();
};

export const isCopartG2AuctionUrl = (targetUrl: string): boolean => {
  try {
    const parsedUrl = new URL(targetUrl);
    const path = parsedUrl.pathname.toLowerCase();

    return (
      parsedUrl.hostname.toLowerCase() === 'g2auction.copart.com' &&
      (path.includes('/g2/auctions.html') || path.includes('/g2/api/v1/buyer/login/'))
    );
  } catch {
    return false;
  }
};

export const isCopartG2BuyerLoginUrl = (targetUrl: string): boolean => {
  try {
    const parsedUrl = new URL(targetUrl);

    return (
      parsedUrl.hostname.toLowerCase() === 'g2auction.copart.com' &&
      parsedUrl.pathname.toLowerCase().includes('/g2/api/v1/buyer/login/')
    );
  } catch {
    return false;
  }
};

export const normalizeCopartG2BuyerLoginUrl = (targetUrl: string): string => {
  try {
    const parsedUrl = new URL(targetUrl);

    if (!isCopartG2BuyerLoginUrl(targetUrl)) {
      return parsedUrl.toString();
    }

    const loginTokenMatch = parsedUrl.pathname.match(/\/g2\/api\/v1\/buyer\/login\/([^/?#]+)/i);

    if (!loginTokenMatch) {
      return parsedUrl.toString();
    }

    const token = decodeURIComponent(loginTokenMatch[1] ?? '').trim();
    const parsedToken = token.match(/^COPART(\d+)([A-Za-z][A-Za-z0-9-]*)$/i);

    if (!parsedToken) {
      return parsedUrl.toString();
    }

    const normalizedYard = parsedToken[1];
    const normalizedLane = parsedToken[2].toUpperCase();
    parsedUrl.pathname = `/g2/api/v1/buyer/login/COPART${normalizedYard}${normalizedLane}`;

    if (!parsedUrl.searchParams.has('siteCode')) {
      parsedUrl.searchParams.set('siteCode', '');
    }

    if (!parsedUrl.searchParams.has('language')) {
      parsedUrl.searchParams.set('language', 'en');
    }

    return parsedUrl.toString();
  } catch {
    return targetUrl;
  }
};

export const resolveCopartWebviewUpstreamReferer = (
  requestedTargetUrl: string,
  resolvedTargetUrl: string,
): string => {
  if (resolvedTargetUrl.includes('/auctionWidget/')) {
    return requestedTargetUrl;
  }

  return resolvedTargetUrl;
};
