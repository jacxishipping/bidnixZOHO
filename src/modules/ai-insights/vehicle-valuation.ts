import { calculateCopartLandedCost, type CopartPaymentMethod } from './copart-fee-calculator';

export interface VehicleValuationInput {
  year?: number | null;
  make?: string | null;
  model?: string | null;
  odometer?: string | number | null;
  damage?: string | null;
  titleCode?: string | null;
  estimatedRetailValue?: number | null;
  shippingEstimate?: number;
  brokerFee?: number;
  exportFee?: number;
  paymentMethod?: CopartPaymentMethod;
  targetMarginPct?: number;
}

export interface VehicleValuationResult {
  source: 'bidnix-deterministic-valuation';
  estimatedCleanRetail: number;
  odometerMiles: number | null;
  mileageAdjustment: number;
  titleCategory: 'clean' | 'rebuilt' | 'salvage' | 'non-repairable' | 'unknown';
  titleDiscountPct: number;
  damageSeverity: 'minimal' | 'moderate' | 'heavy' | 'severe';
  damageDiscountPct: number;
  estimatedRepairReserve: number;
  estimatedSalvageAcv: number;
  recommendedMaxBid: number;
  projectedLandedAtMaxBid: number;
  projectedResaleMargin: number;
  confidence: 'high' | 'medium' | 'low';
  riskFlags: string[];
}

const roundDollars = (value: number) => Math.max(0, Math.round(value));

const parseMiles = (odometer?: string | number | null): number | null => {
  if (typeof odometer === 'number') {
    return Number.isFinite(odometer) && odometer >= 0 ? Math.round(odometer) : null;
  }
  if (typeof odometer !== 'string') return null;
  const digits = odometer.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed >= 0 && parsed < 2_000_000 ? parsed : null;
};

const classifyTitle = (
  titleCode?: string | null,
): { category: VehicleValuationResult['titleCategory']; discountPct: number; flag?: string } => {
  const normalized = (titleCode ?? '').toLowerCase();
  if (!normalized) {
    return { category: 'unknown', discountPct: 0.28 };
  }
  if (
    normalized.includes('destruction') ||
    normalized.includes('non-repairable') ||
    normalized.includes('parts only') ||
    normalized.includes('junk') ||
    normalized.includes('scrap')
  ) {
    return {
      category: 'non-repairable',
      discountPct: 0.58,
      flag: 'Non-repairable / parts-only title severely limits resale value.',
    };
  }
  if (normalized.includes('salvage') || normalized.includes('flood')) {
    return {
      category: 'salvage',
      discountPct: 0.36,
      flag: 'Salvage title typically trades 30-40% below clean retail.',
    };
  }
  if (normalized.includes('rebuilt') || normalized.includes('reconstructed')) {
    return {
      category: 'rebuilt',
      discountPct: 0.22,
      flag: 'Rebuilt title trades at a discount vs clean title.',
    };
  }
  if (normalized.includes('clean') || normalized.includes('clear')) {
    return { category: 'clean', discountPct: 0 };
  }
  return { category: 'unknown', discountPct: 0.28 };
};

const classifyDamage = (
  damage?: string | null,
): {
  severity: VehicleValuationResult['damageSeverity'];
  discountPct: number;
  repairPct: number;
  flag?: string;
} => {
  const normalized = (damage ?? '').toLowerCase();
  if (!normalized || normalized.includes('normal wear') || normalized.includes('minor dent')) {
    return { severity: 'minimal', discountPct: 0.08, repairPct: 0.05 };
  }
  if (
    normalized.includes('burn') ||
    normalized.includes('fire') ||
    normalized.includes('water') ||
    normalized.includes('flood') ||
    normalized.includes('biohazard') ||
    normalized.includes('stripped')
  ) {
    return {
      severity: 'severe',
      discountPct: 0.55,
      repairPct: 0.35,
      flag: `High-risk primary damage (${damage}): inspect electrical/structural hidden costs.`,
    };
  }
  if (
    normalized.includes('rollover') ||
    normalized.includes('all over') ||
    normalized.includes('frame') ||
    normalized.includes('undercarriage') ||
    normalized.includes('mechanical')
  ) {
    return {
      severity: 'heavy',
      discountPct: 0.4,
      repairPct: 0.26,
      flag: `Heavy structural/mechanical damage (${damage}): budget higher repair reserve.`,
    };
  }
  if (normalized.includes('hail') || normalized.includes('vandalism')) {
    return { severity: 'moderate', discountPct: 0.2, repairPct: 0.14 };
  }
  return { severity: 'moderate', discountPct: 0.28, repairPct: 0.18 };
};

export function estimateVehicleValuation(input: VehicleValuationInput): VehicleValuationResult {
  const currentYear = new Date().getFullYear();
  const vehicleYear =
    typeof input.year === 'number' && input.year > 1960 && input.year <= currentYear + 2
      ? input.year
      : currentYear - 6;
  const ageYears = Math.max(0, currentYear - vehicleYear);
  const riskFlags: string[] = [];

  const baselineFromAge = Math.max(4500, Math.round(34000 * Math.pow(0.89, ageYears)));
  const hasRetailInput =
    typeof input.estimatedRetailValue === 'number' &&
    Number.isFinite(input.estimatedRetailValue) &&
    input.estimatedRetailValue > 500;
  const estimatedCleanRetail = hasRetailInput
    ? Math.round(input.estimatedRetailValue!)
    : baselineFromAge;

  const odometerMiles = parseMiles(input.odometer);
  let mileageAdjustment = 0;
  if (odometerMiles !== null) {
    const expectedMiles = Math.max(12000, ageYears * 12500);
    const deltaMiles = odometerMiles - expectedMiles;
    // ~$0.05 per mile deviation, clamped to +/- 20% of clean retail
    const rawAdj = -Math.round(deltaMiles * 0.05);
    const maxAdj = Math.round(estimatedCleanRetail * 0.2);
    mileageAdjustment = Math.max(-maxAdj, Math.min(maxAdj, rawAdj));
    if (odometerMiles > 160_000) {
      riskFlags.push(
        `High odometer (${odometerMiles.toLocaleString('en-US')} mi) lowers resale velocity.`,
      );
    }
  } else {
    riskFlags.push('Odometer missing or unreadable — verify mileage before bidding.');
  }

  const title = classifyTitle(input.titleCode);
  if (title.flag) riskFlags.push(title.flag);

  const damage = classifyDamage(input.damage);
  if (damage.flag) riskFlags.push(damage.flag);

  const retailAdjustedForMiles = Math.max(1500, estimatedCleanRetail + mileageAdjustment);
  const combinedDiscount = Math.min(0.82, title.discountPct + damage.discountPct * 0.65);
  const estimatedRepairReserve = roundDollars(retailAdjustedForMiles * damage.repairPct);
  const estimatedSalvageAcv = roundDollars(retailAdjustedForMiles * (1 - combinedDiscount));

  const targetMarginPct =
    typeof input.targetMarginPct === 'number' &&
    input.targetMarginPct >= 0 &&
    input.targetMarginPct < 0.6
      ? input.targetMarginPct
      : 0.18;

  const shippingEstimate = Math.max(0, input.shippingEstimate ?? 650);
  const brokerFee = Math.max(0, input.brokerFee ?? 250);
  const exportFee = Math.max(0, input.exportFee ?? 0);
  const targetLandedBudget = Math.max(0, estimatedSalvageAcv * (1 - targetMarginPct));

  // Solve for the highest bid whose full landed cost stays within targetLandedBudget
  let low = 0;
  let high = Math.max(0, Math.round(targetLandedBudget));
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const landed = calculateCopartLandedCost({
      bidAmount: mid,
      paymentMethod: input.paymentMethod ?? 'secured',
      shippingEstimate,
      brokerFee,
      exportFee,
    }).totalLandedCost;

    if (landed <= targetLandedBudget) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  const recommendedMaxBid = Math.floor(low / 50) * 50;
  const landedAtMax = calculateCopartLandedCost({
    bidAmount: recommendedMaxBid,
    paymentMethod: input.paymentMethod ?? 'secured',
    shippingEstimate,
    brokerFee,
    exportFee,
  }).totalLandedCost;

  const projectedResaleMargin = Math.round(estimatedSalvageAcv - landedAtMax);

  const knownSignals =
    Number(hasRetailInput) +
    Number(odometerMiles !== null) +
    Number(Boolean(input.damage)) +
    Number(Boolean(input.titleCode));
  const confidence: VehicleValuationResult['confidence'] =
    knownSignals >= 4 ? 'high' : knownSignals >= 2 ? 'medium' : 'low';

  return {
    source: 'bidnix-deterministic-valuation',
    estimatedCleanRetail,
    odometerMiles,
    mileageAdjustment,
    titleCategory: title.category,
    titleDiscountPct: Math.round(title.discountPct * 100),
    damageSeverity: damage.severity,
    damageDiscountPct: Math.round(damage.discountPct * 100),
    estimatedRepairReserve,
    estimatedSalvageAcv,
    recommendedMaxBid,
    projectedLandedAtMaxBid: Math.round(landedAtMax),
    projectedResaleMargin,
    confidence,
    riskFlags,
  };
}
