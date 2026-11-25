export type CopartPaymentMethod = 'secured' | 'unsecured';

export interface LandedCostInput {
  bidAmount: number;
  paymentMethod?: CopartPaymentMethod;
  shippingEstimate?: number;
  brokerFee?: number;
  exportFee?: number;
}

export interface LandedCostBreakdown {
  bidAmount: number;
  paymentMethod: CopartPaymentMethod;
  buyerFee: number;
  virtualBidFee: number;
  gateFee: number;
  environmentalFee: number;
  titlePickupFee: number;
  copartFeesSubtotal: number;
  brokerFee: number;
  shippingEstimate: number;
  exportFee: number;
  totalLandedCost: number;
  effectiveFeePercent: number;
}

const GATE_FEE = 79;
const ENVIRONMENTAL_FEE = 10;
const TITLE_PICKUP_FEE = 20;

const roundCents = (value: number): number => Math.round(value * 100) / 100;

/**
 * Standard Copart US secured buyer fee schedule (indicative estimate).
 * Unsecured payments add ~2% / higher flat tiers per Copart fee guidelines.
 */
export function calculateCopartBuyerFee(
  bidAmount: number,
  paymentMethod: CopartPaymentMethod = 'secured',
): number {
  const amount = Math.max(0, Number.isFinite(bidAmount) ? bidAmount : 0);

  let securedFee: number;
  if (amount < 50) securedFee = 1;
  else if (amount < 100) securedFee = 1;
  else if (amount < 200) securedFee = 25;
  else if (amount < 300) securedFee = 50;
  else if (amount < 350) securedFee = 75;
  else if (amount < 400) securedFee = 75;
  else if (amount < 450) securedFee = 110;
  else if (amount < 500) securedFee = 110;
  else if (amount < 600) securedFee = 135;
  else if (amount < 700) securedFee = 150;
  else if (amount < 800) securedFee = 165;
  else if (amount < 900) securedFee = 180;
  else if (amount < 1000) securedFee = 195;
  else if (amount < 1200) securedFee = 230;
  else if (amount < 1300) securedFee = 250;
  else if (amount < 1400) securedFee = 265;
  else if (amount < 1500) securedFee = 280;
  else if (amount < 1600) securedFee = 295;
  else if (amount < 1800) securedFee = 325;
  else if (amount < 2000) securedFee = 355;
  else if (amount < 2400) securedFee = 390;
  else if (amount < 2500) securedFee = 425;
  else if (amount < 3000) securedFee = 460;
  else if (amount < 3500) securedFee = 505;
  else if (amount < 4000) securedFee = 555;
  else if (amount < 4500) securedFee = 600;
  else if (amount < 5000) securedFee = 625;
  else if (amount < 6000) securedFee = 650;
  else if (amount < 7500) securedFee = 675;
  else if (amount < 10000) securedFee = 700;
  else if (amount < 15000) securedFee = 725;
  else securedFee = roundCents(amount * 0.06);

  if (paymentMethod === 'unsecured') {
    return roundCents(securedFee + Math.max(25, amount * 0.02));
  }

  return roundCents(securedFee);
}

/**
 * Standard Copart virtual/live online bid fee tiers.
 */
export function calculateCopartVirtualBidFee(bidAmount: number): number {
  const amount = Math.max(0, Number.isFinite(bidAmount) ? bidAmount : 0);

  if (amount < 100) return 0;
  if (amount < 500) return 39;
  if (amount < 1000) return 49;
  if (amount < 1500) return 69;
  if (amount < 2000) return 79;
  if (amount < 4000) return 89;
  if (amount < 6000) return 99;
  if (amount < 8000) return 119;
  return 129;
}

export function calculateCopartLandedCost(input: LandedCostInput): LandedCostBreakdown {
  const bidAmount = roundCents(Math.max(0, Number.isFinite(input.bidAmount) ? input.bidAmount : 0));
  const paymentMethod: CopartPaymentMethod =
    input.paymentMethod === 'unsecured' ? 'unsecured' : 'secured';
  const shippingEstimate = roundCents(
    Math.max(0, Number.isFinite(input.shippingEstimate ?? 0) ? (input.shippingEstimate ?? 0) : 0),
  );
  const brokerFee = roundCents(
    Math.max(0, Number.isFinite(input.brokerFee ?? 0) ? (input.brokerFee ?? 0) : 0),
  );
  const exportFee = roundCents(
    Math.max(0, Number.isFinite(input.exportFee ?? 0) ? (input.exportFee ?? 0) : 0),
  );

  const buyerFee = calculateCopartBuyerFee(bidAmount, paymentMethod);
  const virtualBidFee = calculateCopartVirtualBidFee(bidAmount);
  const gateFee = bidAmount > 0 ? GATE_FEE : 0;
  const environmentalFee = bidAmount > 0 ? ENVIRONMENTAL_FEE : 0;
  const titlePickupFee = bidAmount > 0 ? TITLE_PICKUP_FEE : 0;

  const copartFeesSubtotal = roundCents(
    buyerFee + virtualBidFee + gateFee + environmentalFee + titlePickupFee,
  );
  const totalLandedCost = roundCents(
    bidAmount + copartFeesSubtotal + brokerFee + shippingEstimate + exportFee,
  );
  const effectiveFeePercent =
    bidAmount > 0 ? roundCents(((totalLandedCost - bidAmount) / bidAmount) * 100) : 0;

  return {
    bidAmount,
    paymentMethod,
    buyerFee,
    virtualBidFee,
    gateFee,
    environmentalFee,
    titlePickupFee,
    copartFeesSubtotal,
    brokerFee,
    shippingEstimate,
    exportFee,
    totalLandedCost,
    effectiveFeePercent,
  };
}

