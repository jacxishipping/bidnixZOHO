const COPART_ORIGIN = 'https://www.copart.com';
const COPART_DASHBOARD_PATH = '/auctionDashboard';
const COPART_G2_ORIGIN = 'https://g2auction.copart.com';
const COPART_G2_PATH = '/g2/auctions.html';

const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim();

const isCopartHost = (hostname: string) => {
  const normalizedHost = hostname.toLowerCase();
  return (
    normalizedHost === 'copart.com' ||
    normalizedHost === 'www.copart.com' ||
    normalizedHost.endsWith('.copart.com')
  );
};

const isCopartG2Host = (hostname: string) => hostname.toLowerCase() === 'g2auction.copart.com';

export const buildCopartLotUrl = (lotNumber: string) => {
  const normalizedLotNumber = lotNumber.replace(/\D/g, '');
  return `${COPART_ORIGIN}/lot/${normalizedLotNumber}`;
};

export const buildCopartAuctionDashboardUrl = (yardNumber: string, laneName: string) => {
  const normalizedYardNumber = normalizeText(yardNumber);
  const normalizedLaneName = normalizeText(laneName);
  const url = new URL(COPART_DASHBOARD_PATH, COPART_ORIGIN);

  url.searchParams.set('auctionDetails', `${normalizedYardNumber}-${normalizedLaneName}`);

  return url.toString();
};

export const buildCopartG2Url = (auctionDetails?: string | null) => {
  const url = new URL(COPART_G2_PATH, COPART_G2_ORIGIN);

  url.searchParams.set('siteLanguage', 'en');
  url.searchParams.set('appId', 'g2');

  const normalizedAuctionDetails = auctionDetails ? normalizeText(auctionDetails) : '';
  if (normalizedAuctionDetails) {
    url.searchParams.set('auctionDetails', normalizedAuctionDetails);
  }

  return url.toString();
};

export const buildCopartLiveAuctionUrl = (yardNumber?: string | null, laneName?: string | null) => {
  const auctionDetails = yardNumber && laneName ? `${yardNumber}-${laneName}` : null;
  return buildCopartG2Url(auctionDetails);
};

type NormalizeCopartTargetUrlOptions = {
  preferG2Auction?: boolean;
  yardNumber?: string | null;
  laneName?: string | null;
};

export const normalizeCopartTargetUrl = (
  targetUrl?: string | null,
  lotNumber?: string | null,
  options?: NormalizeCopartTargetUrlOptions,
) => {
  const trimmedTargetUrl = targetUrl?.trim();
  const fallbackLiveAuctionUrl = options?.preferG2Auction
    ? buildCopartLiveAuctionUrl(options.yardNumber, options.laneName)
    : null;

  if (trimmedTargetUrl) {
    if (
      options?.preferG2Auction &&
      !trimmedTargetUrl.includes('://') &&
      trimmedTargetUrl.includes('auctionDetails=')
    ) {
      const searchParams = new URLSearchParams(trimmedTargetUrl.replace(/^\?/, ''));
      return buildCopartG2Url(searchParams.get('auctionDetails'));
    }

    if (/^\d{6,}$/.test(trimmedTargetUrl)) {
      return fallbackLiveAuctionUrl ?? buildCopartLotUrl(trimmedTargetUrl);
    }

    if (/^\/lot\/\d+/i.test(trimmedTargetUrl)) {
      return fallbackLiveAuctionUrl ?? new URL(trimmedTargetUrl, COPART_ORIGIN).toString();
    }

    if (/^\/(auctionDashboard|auctionWidget)\b/i.test(trimmedTargetUrl)) {
      if (options?.preferG2Auction) {
        const parsed = new URL(trimmedTargetUrl, COPART_ORIGIN);
        return buildCopartG2Url(parsed.searchParams.get('auctionDetails'));
      }

      return new URL(trimmedTargetUrl, COPART_ORIGIN).toString();
    }

    if (/^(auctionDashboard|auctionWidget)\b/i.test(trimmedTargetUrl)) {
      const parsed = new URL(`/${trimmedTargetUrl.replace(/^\/+/, '')}`, COPART_ORIGIN);
      return options?.preferG2Auction
        ? buildCopartG2Url(parsed.searchParams.get('auctionDetails'))
        : parsed.toString();
    }

    if (trimmedTargetUrl.includes('auctionDetails=') && !trimmedTargetUrl.includes('://')) {
      return options?.preferG2Auction
        ? buildCopartG2Url(
            new URLSearchParams(trimmedTargetUrl.replace(/^\?/, '')).get('auctionDetails'),
          )
        : new URL(
            `${COPART_DASHBOARD_PATH}?${trimmedTargetUrl.replace(/^\?/, '')}`,
            COPART_ORIGIN,
          ).toString();
    }

    try {
      const parsed = new URL(trimmedTargetUrl, COPART_ORIGIN);

      if (!isCopartHost(parsed.hostname)) {
        return (
          fallbackLiveAuctionUrl ??
          (lotNumber
            ? buildCopartLotUrl(lotNumber)
            : new URL(COPART_DASHBOARD_PATH, COPART_ORIGIN).toString())
        );
      }

      if (options?.preferG2Auction && !isCopartG2Host(parsed.hostname)) {
        return buildCopartG2Url(parsed.searchParams.get('auctionDetails'));
      }

      parsed.protocol = 'https:';
      return parsed.toString();
    } catch {
      // Fall through to lot/dashboard fallback.
    }
  }

  if (fallbackLiveAuctionUrl) {
    return fallbackLiveAuctionUrl;
  }

  if (lotNumber) {
    return buildCopartLotUrl(lotNumber);
  }

  return new URL(COPART_DASHBOARD_PATH, COPART_ORIGIN).toString();
};
