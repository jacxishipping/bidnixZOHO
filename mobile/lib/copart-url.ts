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

const parseAuctionDetails = (auctionDetails?: string | null) => {
  const normalizedAuctionDetails = auctionDetails ? normalizeText(auctionDetails) : '';

  if (!normalizedAuctionDetails) {
    return {
      yardNumber: '',
      laneName: '',
    };
  }

  const separatorIndex = normalizedAuctionDetails.indexOf('-');

  if (separatorIndex < 0) {
    return {
      yardNumber: normalizedAuctionDetails,
      laneName: '',
    };
  }

  return {
    yardNumber: normalizedAuctionDetails.slice(0, separatorIndex).trim(),
    laneName: normalizedAuctionDetails.slice(separatorIndex + 1).trim(),
  };
};

export const buildCopartG2Url = (
  yardNumber?: string | null,
  laneName?: string | null,
  auctionDetails?: string | null,
) => {
  const url = new URL(COPART_G2_PATH, COPART_G2_ORIGIN);

  url.searchParams.set('siteLanguage', 'en');
  url.searchParams.set('appId', 'g2');

  const parsedAuctionDetails = parseAuctionDetails(auctionDetails);
  const normalizedYardNumber = normalizeText(yardNumber || parsedAuctionDetails.yardNumber);
  const normalizedLaneName = normalizeText(laneName || parsedAuctionDetails.laneName);

  if (normalizedYardNumber) {
    url.searchParams.set('auctionId', normalizedYardNumber);
  }

  if (normalizedLaneName) {
    url.searchParams.set('lane', normalizedLaneName);
  }

  return url.toString();
};

export const buildCopartLiveAuctionUrl = (yardNumber?: string | null, laneName?: string | null) => {
  return buildCopartG2Url(yardNumber, laneName);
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
      return buildCopartG2Url(
        options.yardNumber,
        options.laneName,
        searchParams.get('auctionDetails'),
      );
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
        return buildCopartG2Url(
          options.yardNumber,
          options.laneName,
          parsed.searchParams.get('auctionDetails'),
        );
      }

      return new URL(trimmedTargetUrl, COPART_ORIGIN).toString();
    }

    if (/^(auctionDashboard|auctionWidget)\b/i.test(trimmedTargetUrl)) {
      const parsed = new URL(`/${trimmedTargetUrl.replace(/^\/+/, '')}`, COPART_ORIGIN);
      return options?.preferG2Auction
        ? buildCopartG2Url(
            options.yardNumber,
            options.laneName,
            parsed.searchParams.get('auctionDetails'),
          )
        : parsed.toString();
    }

    if (trimmedTargetUrl.includes('auctionDetails=') && !trimmedTargetUrl.includes('://')) {
      return options?.preferG2Auction
        ? buildCopartG2Url(
            options.yardNumber,
            options.laneName,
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

      if (options?.preferG2Auction) {
        return buildCopartG2Url(
          options.yardNumber || parsed.searchParams.get('auctionId'),
          options.laneName || parsed.searchParams.get('lane'),
          parsed.searchParams.get('auctionDetails'),
        );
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
