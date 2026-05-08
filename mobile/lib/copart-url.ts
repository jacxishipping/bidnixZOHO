const COPART_ORIGIN = 'https://www.copart.com';
const COPART_DASHBOARD_PATH = '/auctionDashboard';

const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim();

const isCopartHost = (hostname: string) => {
  const normalizedHost = hostname.toLowerCase();
  return normalizedHost === 'copart.com' || normalizedHost === 'www.copart.com' || normalizedHost.endsWith('.copart.com');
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

export const normalizeCopartTargetUrl = (targetUrl?: string | null, lotNumber?: string | null) => {
  const trimmedTargetUrl = targetUrl?.trim();

  if (trimmedTargetUrl) {
    if (/^\d{6,}$/.test(trimmedTargetUrl)) {
      return buildCopartLotUrl(trimmedTargetUrl);
    }

    if (/^\/lot\/\d+/i.test(trimmedTargetUrl)) {
      return new URL(trimmedTargetUrl, COPART_ORIGIN).toString();
    }

    if (/^\/(auctionDashboard|auctionWidget)\b/i.test(trimmedTargetUrl)) {
      return new URL(trimmedTargetUrl, COPART_ORIGIN).toString();
    }

    if (/^(auctionDashboard|auctionWidget)\b/i.test(trimmedTargetUrl)) {
      return new URL(`/${trimmedTargetUrl.replace(/^\/+/, '')}`, COPART_ORIGIN).toString();
    }

    if (trimmedTargetUrl.includes('auctionDetails=') && !trimmedTargetUrl.includes('://')) {
      return new URL(`${COPART_DASHBOARD_PATH}?${trimmedTargetUrl.replace(/^\?/, '')}`, COPART_ORIGIN).toString();
    }

    try {
      const parsed = new URL(trimmedTargetUrl, COPART_ORIGIN);

      if (!isCopartHost(parsed.hostname)) {
        return lotNumber ? buildCopartLotUrl(lotNumber) : new URL(COPART_DASHBOARD_PATH, COPART_ORIGIN).toString();
      }

      parsed.protocol = 'https:';
      return parsed.toString();
    } catch {
      // Fall through to lot/dashboard fallback.
    }
  }

  if (lotNumber) {
    return buildCopartLotUrl(lotNumber);
  }

  return new URL(COPART_DASHBOARD_PATH, COPART_ORIGIN).toString();
};