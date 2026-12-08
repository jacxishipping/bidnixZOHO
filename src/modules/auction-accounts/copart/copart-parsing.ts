import { BidStatus } from '@prisma/client';

export function parseLotNumber(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  const match = value.match(/(\d{6,})/);
  return match?.[1] ?? null;
}

export function buildTodaysAuctionLabel(values: Record<string, string>): string | null {
  const year = values['Year'];
  const make = values['Make'];
  const model = values['Model'];
  const directLabel =
    values['Vehicle'] ?? values['Description'] ?? values['Sale Title'] ?? values['Title'];

  const joinedVehicleLabel = [year, make, model]
    .filter((value): value is string => Boolean(value && value.trim()))
    .map((value) => value.trim())
    .join(' ');

  return joinedVehicleLabel || directLabel || null;
}

export function determineTodaysAuctionState(value: string): 'live-now' | 'later-today' | 'unknown' {
  const normalized = value.toLowerCase();

  if (!normalized) {
    return 'unknown';
  }

  if (
    normalized.includes('live right now') ||
    normalized.includes('in progress') ||
    normalized.includes('live now') ||
    normalized.includes('join auction') ||
    normalized.includes('running now') ||
    normalized.includes('on block')
  ) {
    return 'live-now';
  }

  if (
    normalized.includes('later today') ||
    normalized.includes('upcoming') ||
    normalized.includes('waiting') ||
    normalized.includes('starts later') ||
    normalized.includes('today at') ||
    normalized.includes('preview') ||
    normalized.includes('later') ||
    normalized.includes('bid now') ||
    normalized.includes('schedule') ||
    normalized.includes('scheduled') ||
    normalized.includes('today') ||
    normalized.includes('am') ||
    normalized.includes('pm') ||
    /\b\d{1,2}:\d{2}\b/.test(normalized) ||
    /\b(?:est|cst|mst|pst|edt|cdt|mdt|pdt|gmt|utc)\b/.test(normalized)
  ) {
    return 'later-today';
  }

  return 'unknown';
}

export function parseCurrency(value: string | undefined): number | null {
  if (!value) {
    return null;
  }

  const match = value.match(/\$\s?([\d,]+(?:\.\d{1,2})?)/);
  if (!match) {
    return null;
  }

  return Number.parseFloat(match[1].replace(/,/g, ''));
}

export function parseInteger(value: string | undefined): number | null {
  if (!value) {
    return null;
  }

  const match = value.match(/\d+/);
  return match ? Number.parseInt(match[0], 10) : null;
}

export function parseDate(value: string | undefined): string | null {
  if (!value || value.toLowerCase() === 'future') {
    return null;
  }

  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

export function mapBidStatus(value: string | undefined): BidStatus {
  const normalized = (value ?? '').toLowerCase();

  if (normalized.includes('outbid')) {
    return BidStatus.outbid;
  }

  if (normalized.includes('won')) {
    return BidStatus.won;
  }

  if (normalized.includes('lost')) {
    return BidStatus.lost;
  }

  if (normalized.includes('winning') || normalized.includes('current bid')) {
    return BidStatus.submitted;
  }

  return BidStatus.pending;
}

export function parsePaymentStatus(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  const normalized = value.replace(/\$\s?[\d,]+(?:\.\d{1,2})?/g, '').trim();
  return normalized || null;
}

export function buildVehicleDescription(parts: {
  location?: string;
  titleCode?: string;
  damage?: string;
  bidStatus?: string;
  paymentStatus?: string;
}): string | null {
  const segments = [
    parts.location ? `Location: ${parts.location}` : null,
    parts.titleCode ? `Title: ${parts.titleCode}` : null,
    parts.damage ? `Damage: ${parts.damage}` : null,
    parts.bidStatus ? `Bid: ${parts.bidStatus}` : null,
    parts.paymentStatus ? `Payment: ${parts.paymentStatus}` : null,
  ].filter(Boolean);

  return segments.length > 0 ? segments.join(' | ') : null;
}

export function buildCopartSaleTitle(parts: {
  year?: number | null;
  make?: string | null;
  model?: string | null;
  auctionDate?: string | null;
  location?: string | null;
}): string | null {
  const vehicleName = [parts.year, parts.make, parts.model]
    .filter(
      (value): value is string | number =>
        value !== null && value !== undefined && String(value).trim().length > 0,
    )
    .map((value) => String(value).trim())
    .join(' ');
  const formattedAuctionDate = parts.auctionDate ? formatCopartSaleDate(parts.auctionDate) : null;
  const detailParts = [
    formattedAuctionDate ? `Sale ${formattedAuctionDate}` : null,
    parts.location?.trim(),
  ].filter((value): value is string => Boolean(value));

  if (!vehicleName && detailParts.length === 0) {
    return null;
  }

  if (detailParts.length === 0) {
    return vehicleName;
  }

  if (!vehicleName) {
    return detailParts.join(' | ');
  }

  return `${vehicleName} | ${detailParts.join(' | ')}`;
}

export function formatCopartSaleDate(value: string): string {
  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return value.trim();
  }

  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
}

export function buildCopartLotUrl(lotNumber: string): string {
  return `https://www.copart.com/lot/${lotNumber}`;
}
